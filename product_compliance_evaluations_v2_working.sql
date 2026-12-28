-- ============================================================
-- AFRIK'UP
-- EVOLUTION 1 : EVALUATIONS GLOBALES DE CONFORMITE
-- MIGRATION CONSOLIDEE - VERSION A VERIFIER AVANT EXECUTION
--
-- Cette migration :
--   1. cree les evaluations globales ;
--   2. rattache chaque controle individuel a son evaluation ;
--   3. conserve toutes les regles du moteur existant ;
--   4. securise l'approbation sur l'evaluation complete et le snapshot.
--
-- A executer uniquement apres validation explicite.
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- 1. TABLE DES EVALUATIONS GLOBALES
-- ------------------------------------------------------------

CREATE TABLE public.product_compliance_evaluations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id uuid NOT NULL
        REFERENCES public.products(id) ON DELETE CASCADE,
    result text NOT NULL
        CHECK (result IN ('compliant', 'review_required', 'non_compliant')),
    risk_score integer NOT NULL DEFAULT 0
        CHECK (risk_score BETWEEN 0 AND 100),
    rules_applied integer NOT NULL DEFAULT 0
        CHECK (rules_applied >= 0),
    findings jsonb NOT NULL DEFAULT '[]'::jsonb,
    product_snapshot jsonb NOT NULL,
    actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    actor_type text NOT NULL CHECK (actor_type IN ('admin', 'seller')),
    checked_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

ALTER TABLE public.product_compliance_checks
    ADD COLUMN evaluation_id uuid
    REFERENCES public.product_compliance_evaluations(id)
    ON DELETE SET NULL;

CREATE INDEX idx_compliance_evaluations_product
    ON public.product_compliance_evaluations (product_id, checked_at DESC, id DESC);

CREATE INDEX idx_compliance_checks_evaluation
    ON public.product_compliance_checks (evaluation_id);

ALTER TABLE public.product_compliance_evaluations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.product_compliance_evaluations
    FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.product_compliance_evaluations TO service_role;

-- ------------------------------------------------------------
-- 2. MOTEUR DE CONFORMITE AVEC EVALUATION GLOBALE
-- Le nom et la signature restent inchanges.
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.evaluate_product_compliance(p_product_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_product public.products%ROWTYPE;
    v_store public.stores%ROWTYPE;
    v_rule RECORD;
    v_control RECORD;
    v_actor_type text;
    v_admin boolean := false;
    v_has_admin_control boolean := false;

    v_total_rules integer := 0;
    v_score integer := 0;
    v_rule_score integer;
    v_result text := 'compliant';
    v_rule_result text;

    v_findings jsonb := '[]'::jsonb;
    v_rule_findings jsonb;
    v_finding jsonb;

    v_required jsonb;
    v_prohibited jsonb;
    v_suspicious jsonb;
    v_allowed jsonb;
    v_blocked jsonb;
    v_documents jsonb;

    v_field text;
    v_value text;
    v_term text;
    v_minimum numeric;
    v_maximum numeric;
    v_limit_action text;
    v_price_config_valid boolean;
    v_auto_max numeric;
    v_reinforced_max numeric;
    v_human_min numeric;

    v_rule_version_id uuid;
    v_queue_reason text;
    v_queue_priority integer := 3;
    v_rule_requires_review boolean;
    v_rule_reject boolean;

    v_evaluation_id uuid;
    v_product_snapshot jsonb;
BEGIN
    -- 1. Authentification obligatoire.
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentification obligatoire'
            USING ERRCODE = '42501';
    END IF;

    -- 2. Charger et verrouiller le produit.
    SELECT *
      INTO v_product
      FROM public.products
     WHERE id = p_product_id
     FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Produit introuvable';
    END IF;

    -- 3. Charger et verrouiller la boutique pendant la photographie.
    SELECT *
      INTO v_store
      FROM public.stores
     WHERE id = v_product.store_id
     FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Boutique introuvable';
    END IF;

    -- 4. Vérifier les droits.
    v_admin := public.has_admin_permission('manage_moderation_queue');

    IF v_admin THEN
        v_actor_type := 'admin';
    ELSIF v_store.seller_id = auth.uid() THEN
        v_actor_type := 'seller';
    ELSE
        RAISE EXCEPTION 'Accès non autorisé à ce produit'
            USING ERRCODE = '42501';
    END IF;

    -- 5. Photographier le produit et le pays de la boutique.
    v_product_snapshot := jsonb_build_object(
        'product', to_jsonb(v_product),
        'store_country', v_store.country
    );

    -- 6. Creer l'evaluation AVANT les controles individuels.
    -- La valeur provisoire review_required est prudente.
    -- Toute erreur annule l'ensemble de la transaction.
    INSERT INTO public.product_compliance_evaluations (
        product_id,
        result,
        risk_score,
        rules_applied,
        findings,
        product_snapshot,
        actor_id,
        actor_type
    )
    VALUES (
        p_product_id,
        'review_required',
        0,
        0,
        '[]'::jsonb,
        v_product_snapshot,
        auth.uid(),
        v_actor_type
    )
    RETURNING id INTO v_evaluation_id;

    -- 7. Contrôles administratifs actifs.
    FOR v_control IN
        SELECT control_type, reason
          FROM public.product_administrative_controls
         WHERE product_id = p_product_id
           AND status = 'active'
    LOOP
        v_has_admin_control := true;
        v_findings := v_findings || jsonb_build_array(
            jsonb_build_object(
                'type', 'administrative_control',
                'control_type', v_control.control_type,
                'reason', v_control.reason
            )
        );
    END LOOP;

    -- 8. Parcourir les règles applicables.
    FOR v_rule IN
        SELECT r.*, rv.id AS version_id
          FROM public.moderation_rules r
          LEFT JOIN public.moderation_rule_versions rv
            ON rv.rule_id = r.id
           AND rv.version_number = r.current_version
         WHERE r.is_active = true
           AND (r.country_code IS NULL OR r.country_code = v_store.country)
           AND (r.category IS NULL OR lower(r.category) = lower(v_product.category))
           AND (r.product_type IS NULL OR r.product_type = v_product.product_type)
         ORDER BY r.rule_code
    LOOP
        v_total_rules := v_total_rules + 1;
        v_rule_score := 0;
        v_rule_findings := '[]'::jsonb;
        v_rule_requires_review := false;
        v_rule_reject := false;

        v_required := v_rule.configuration->'required_fields';
        v_prohibited := v_rule.configuration->'prohibited_terms';
        v_suspicious := v_rule.configuration->'suspicious_terms';
        v_allowed := v_rule.configuration->'allowed_categories';
        v_blocked := v_rule.configuration->'blocked_categories';
        v_documents := v_rule.configuration->'required_documents';

        -- 8a. Champs obligatoires.
        IF jsonb_typeof(v_required) = 'array' THEN
            FOR v_field IN
                SELECT jsonb_array_elements_text(v_required)
            LOOP
                v_value := CASE v_field
                    WHEN 'name' THEN v_product.name
                    WHEN 'description' THEN v_product.description
                    WHEN 'price' THEN v_product.price::text
                    WHEN 'category' THEN v_product.category
                    WHEN 'currency' THEN v_product.currency
                    WHEN 'product_type' THEN v_product.product_type
                    WHEN 'image_urls' THEN
                        CASE
                            WHEN v_product.product_type = 'physical'
                                 AND COALESCE(array_length(v_product.image_urls, 1), 0) > 0
                            THEN 'present'
                            WHEN v_product.product_type <> 'physical'
                            THEN 'not_applicable'
                            ELSE NULL
                        END
                    WHEN 'stock_quantity' THEN
                        CASE
                            WHEN v_product.product_type = 'physical'
                            THEN v_product.stock_quantity::text
                            ELSE 'not_applicable'
                        END
                    WHEN 'digital_file_url' THEN
                        CASE
                            WHEN v_product.product_type = 'digital'
                            THEN v_product.digital_file_url
                            ELSE 'not_applicable'
                        END
                    WHEN 'subscription_mode' THEN
                        CASE
                            WHEN v_product.product_type = 'subscription'
                            THEN v_product.subscription_mode
                            ELSE 'not_applicable'
                        END
                    WHEN 'duration_days' THEN
                        CASE
                            WHEN v_product.product_type = 'subscription'
                            THEN v_product.duration_days::text
                            ELSE 'not_applicable'
                        END
                    ELSE '__INVALID_FIELD__'
                END;

                IF v_value = '__INVALID_FIELD__' THEN
                    v_rule_requires_review := true;
                    v_rule_findings := v_rule_findings || jsonb_build_array(
                        jsonb_build_object(
                            'type', 'invalid_required_field_configuration',
                            'field', v_field
                        )
                    );
                ELSIF v_value IS NULL OR length(trim(v_value)) = 0 THEN
                    v_rule_score := v_rule_score + 15;
                    v_rule_findings := v_rule_findings || jsonb_build_array(
                        jsonb_build_object('type', 'missing_field', 'field', v_field)
                    );
                END IF;
            END LOOP;
        END IF;

        -- 8b. Image obligatoire.
        IF v_rule.configuration->>'image_required' = 'true'
           AND COALESCE(array_length(v_product.image_urls, 1), 0) = 0
        THEN
            v_rule_score := v_rule_score + 15;
            v_rule_findings := v_rule_findings || jsonb_build_array(
                jsonb_build_object('type', 'missing_image')
            );
        END IF;

        -- 8c. Termes interdits.
        IF jsonb_typeof(v_prohibited) = 'array' THEN
            FOR v_term IN
                SELECT jsonb_array_elements_text(v_prohibited)
            LOOP
                IF strpos(
                    lower(COALESCE(v_product.name, '') || ' ' ||
                          COALESCE(v_product.description, '')),
                    lower(v_term)
                ) > 0
                THEN
                    v_rule_score := v_rule_score + 40;
                    v_rule_findings := v_rule_findings || jsonb_build_array(
                        jsonb_build_object('type', 'prohibited_term', 'term', v_term)
                    );
                    v_rule_reject := true;
                END IF;
            END LOOP;
        END IF;

        -- 8d. Termes suspects.
        IF jsonb_typeof(v_suspicious) = 'array' THEN
            FOR v_term IN
                SELECT jsonb_array_elements_text(v_suspicious)
            LOOP
                IF strpos(
                    lower(COALESCE(v_product.name, '') || ' ' ||
                          COALESCE(v_product.description, '')),
                    lower(v_term)
                ) > 0
                THEN
                    v_rule_score := v_rule_score + 15;
                    v_rule_findings := v_rule_findings || jsonb_build_array(
                        jsonb_build_object('type', 'suspicious_term', 'term', v_term)
                    );
                END IF;
            END LOOP;
        END IF;

        -- 8e. Catégories interdites et listes blanches.
        IF jsonb_typeof(v_blocked) = 'array'
           AND v_product.category IS NOT NULL
           AND EXISTS (
               SELECT 1
                 FROM jsonb_array_elements_text(v_blocked) AS x(value)
                WHERE lower(x.value) = lower(v_product.category)
           )
        THEN
            v_rule_score := v_rule_score + 60;
            v_rule_findings := v_rule_findings || jsonb_build_array(
                jsonb_build_object('type', 'blocked_category', 'category', v_product.category)
            );
            v_rule_reject := true;
        END IF;

        IF jsonb_typeof(v_allowed) = 'array'
           AND jsonb_array_length(v_allowed) > 0
           AND v_product.category IS NOT NULL
           AND NOT EXISTS (
               SELECT 1
                 FROM jsonb_array_elements_text(v_allowed) AS x(value)
                WHERE lower(x.value) = lower(v_product.category)
           )
        THEN
            v_rule_score := v_rule_score + 40;
            v_rule_findings := v_rule_findings || jsonb_build_array(
                jsonb_build_object('type', 'category_not_allowed', 'category', v_product.category)
            );
        END IF;

        -- 8f. Limites de prix : validation stricte de la configuration.
        IF v_rule.configuration ? 'price_limits' THEN
            v_minimum := NULL;
            v_maximum := NULL;
            v_price_config_valid := true;

            v_limit_action := COALESCE(
                v_rule.configuration->'price_limits'->>'action',
                'review'
            );

            IF jsonb_typeof(v_rule.configuration->'price_limits')
                   IS DISTINCT FROM 'object'
               OR v_limit_action NOT IN ('allow', 'review', 'reject')
            THEN
                v_price_config_valid := false;
            END IF;

            IF v_price_config_valid
               AND v_rule.configuration->'price_limits' ? 'minimum'
            THEN
                IF COALESCE(
                    v_rule.configuration->'price_limits'->>'minimum', ''
                ) !~ '^[0-9]+([.][0-9]+)?$' THEN
                    v_price_config_valid := false;
                ELSE
                    v_minimum :=
                        (v_rule.configuration->'price_limits'->>'minimum')::numeric;
                END IF;
            END IF;

            IF v_price_config_valid
               AND v_rule.configuration->'price_limits' ? 'maximum'
            THEN
                IF COALESCE(
                    v_rule.configuration->'price_limits'->>'maximum', ''
                ) !~ '^[0-9]+([.][0-9]+)?$' THEN
                    v_price_config_valid := false;
                ELSE
                    v_maximum :=
                        (v_rule.configuration->'price_limits'->>'maximum')::numeric;
                END IF;
            END IF;

            IF v_minimum IS NULL AND v_maximum IS NULL THEN
                v_price_config_valid := false;
            END IF;

            IF v_price_config_valid
               AND v_minimum IS NOT NULL
               AND v_maximum IS NOT NULL
               AND v_minimum > v_maximum
            THEN
                v_price_config_valid := false;
            END IF;

            IF NOT v_price_config_valid THEN
                v_rule_requires_review := true;
                v_rule_findings := v_rule_findings || jsonb_build_array(
                    jsonb_build_object(
                        'type', 'invalid_price_configuration',
                        'message', 'Configuration des limites de prix invalide.'
                    )
                );
            ELSIF (v_minimum IS NOT NULL AND v_product.price < v_minimum)
               OR (v_maximum IS NOT NULL AND v_product.price > v_maximum)
            THEN
                v_rule_score := v_rule_score + 30;

                IF v_limit_action = 'reject' THEN
                    v_rule_reject := true;
                ELSIF v_limit_action = 'review' THEN
                    v_rule_requires_review := true;
                END IF;

                v_rule_findings := v_rule_findings || jsonb_build_array(
                    jsonb_build_object(
                        'type', 'price_out_of_range',
                        'price', v_product.price,
                        'minimum', v_minimum,
                        'maximum', v_maximum,
                        'action', v_limit_action
                    )
                );
            END IF;
        END IF;

        -- 8g. Justificatifs : vérification humaine obligatoire.
        IF jsonb_typeof(v_documents) = 'array'
           AND jsonb_array_length(v_documents) > 0
        THEN
            v_rule_requires_review := true;
            v_rule_findings := v_rule_findings || jsonb_build_array(
                jsonb_build_object(
                    'type', 'documents_verification_required',
                    'documents', v_documents
                )
            );
        END IF;

        -- 8h. Seuils de risque.
        -- Seuils globaux fixes : aucune regle ne peut les modifier.
        v_auto_max := 20;
        v_reinforced_max := 50;
        v_human_min := 51;

        v_rule_score := LEAST(100, v_rule_score);

        -- Le rejet automatique est reserve aux interdictions explicites.
        -- Les anomalies ordinaires ne provoquent jamais un rejet general.

        -- Le niveau human impose toujours une intervention humaine.
        IF v_rule.control_level = 'human'
           OR v_rule_score >= v_human_min
        THEN
            v_rule_requires_review := true;

        -- Une action review impose une revue en presence d'anomalies.
        ELSIF v_rule.action = 'review'
              AND jsonb_array_length(v_rule_findings) > 0
        THEN
            v_rule_requires_review := true;

        -- Le niveau reinforced impose toujours une revue.
        ELSIF v_rule.control_level = 'reinforced' THEN
            v_rule_requires_review := true;

        -- Les seuils de risque s'appliquent a toutes les actions,
        -- y compris allow.
        ELSIF v_rule_score > v_auto_max THEN
            v_rule_requires_review := true;
        END IF;

        -- 8i. Determiner le resultat de cette regle.
        IF v_rule_reject THEN
            v_rule_result := 'non_compliant';
            v_result := 'non_compliant';
        ELSIF v_rule_requires_review THEN
            v_rule_result := 'review_required';
            IF v_result <> 'non_compliant' THEN
                v_result := 'review_required';
            END IF;
        ELSE
            v_rule_result := 'compliant';
        END IF;

        -- 8j. Ajouter les anomalies au rapport general.
        v_findings := v_findings || jsonb_build_array(
            jsonb_build_object(
                'rule_code', v_rule.rule_code,
                'rule_name', v_rule.name,
                'control_level', v_rule.control_level,
                'review_level', CASE
                    WHEN v_rule.control_level = 'human'
                         OR v_rule_score >= v_human_min
                    THEN 'human'
                    WHEN v_rule_score > v_reinforced_max
                    THEN 'elevated_reinforced'
                    WHEN v_rule.control_level = 'reinforced'
                         OR v_rule_score > v_auto_max
                    THEN 'reinforced'
                    ELSE 'automatic'
                END,
                'action', v_rule.action,
                'risk_score', v_rule_score,
                'result', v_rule_result,
                'findings', v_rule_findings
            )
        );

        v_score := GREATEST(v_score, v_rule_score);
        v_rule_version_id := v_rule.version_id;

        -- 8k. Enregistrer le controle avec le lien direct vers l'evaluation.
        INSERT INTO public.product_compliance_checks (
            product_id,
            evaluation_id,
            rule_version_id,
            result,
            risk_score,
            findings,
            engine
        )
        VALUES (
            p_product_id,
            v_evaluation_id,
            v_rule_version_id,
            v_rule_result,
            v_rule_score,
            v_rule_findings,
            'rules'
        );
    END LOOP;

    -- 9. Aucune regle applicable : revue humaine obligatoire.
    IF v_total_rules = 0 THEN
        v_result := 'review_required';

        v_findings := v_findings || jsonb_build_array(
            jsonb_build_object(
                'type', 'no_applicable_moderation_rule',
                'message', 'Aucune regle active applicable : validation humaine obligatoire.'
            )
        );

        INSERT INTO public.product_compliance_checks (
            product_id,
            evaluation_id,
            rule_version_id,
            result,
            risk_score,
            findings,
            engine
        )
        VALUES (
            p_product_id,
            v_evaluation_id,
            NULL,
            'review_required',
            0,
            jsonb_build_array(
                jsonb_build_object('type', 'no_applicable_moderation_rule')
            ),
            'rules'
        );
    END IF;

    -- 10. Un controle administratif actif impose une revue humaine.
    IF v_has_admin_control AND v_result <> 'non_compliant' THEN
        v_result := 'review_required';
    END IF;

    -- 11. Alimenter la file de moderation.
    IF v_result IN ('review_required', 'non_compliant') THEN
        v_queue_reason := CASE
            WHEN v_has_admin_control THEN 'Controle administratif actif ; '
            ELSE ''
        END || CASE
            WHEN v_total_rules = 0 THEN 'Aucune regle de moderation applicable.'
            WHEN v_result = 'non_compliant' THEN 'Anomalie(s) necessitant une decision humaine.'
            ELSE 'Controle humain requis par les regles de moderation.'
        END;

        v_queue_priority := CASE
            WHEN v_result = 'non_compliant' THEN 5
            WHEN v_has_admin_control THEN 5
            WHEN v_score >= 70 THEN 4
            WHEN v_score >= 40 THEN 3
            ELSE 2
        END;

        INSERT INTO public.moderation_review_queue (
            product_id,
            reason,
            priority,
            status,
            created_at
        )
        VALUES (
            p_product_id,
            v_queue_reason,
            v_queue_priority,
            'pending',
            now()
        )
        ON CONFLICT (product_id)
        WHERE status IN ('pending', 'in_review', 'needs_info')
        DO UPDATE SET
            reason = EXCLUDED.reason,
            priority = GREATEST(
                public.moderation_review_queue.priority,
                EXCLUDED.priority
            );
    END IF;

    -- 12. Finaliser l'evaluation globale.
    UPDATE public.product_compliance_evaluations
       SET result = v_result,
           risk_score = v_score,
           rules_applied = v_total_rules,
           findings = v_findings
     WHERE id = v_evaluation_id;

    -- 13. Enregistrer l'historique.
    INSERT INTO public.product_moderation_history (
        product_id,
        actor_id,
        actor_type,
        event_type,
        reason,
        details
    )
    VALUES (
        p_product_id,
        auth.uid(),
        v_actor_type,
        'compliance_evaluated',
        'Analyse de conformite effectuee',
        jsonb_build_object(
            'evaluation_id', v_evaluation_id,
            'result', v_result,
            'risk_score', v_score,
            'rules_applied', v_total_rules,
            'administrative_control_active', v_has_admin_control,
            'findings', v_findings
        )
    );

    -- 14. Retourner le rapport sans modifier le statut du produit.
    RETURN jsonb_build_object(
        'product_id', p_product_id,
        'evaluation_id', v_evaluation_id,
        'result', v_result,
        'risk_score', v_score,
        'rules_applied', v_total_rules,
        'administrative_control_active', v_has_admin_control,
        'review_queue_updated',
            v_result IN ('review_required', 'non_compliant'),
        'status_modified', false,
        'product_snapshot_saved', true,
        'findings', v_findings
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.evaluate_product_compliance(uuid)
    FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.evaluate_product_compliance(uuid)
    TO authenticated, service_role;

-- ------------------------------------------------------------
-- 3. APPROBATION SECURISEE SUR L'EVALUATION GLOBALE
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.approve_product(p_product_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_product public.products%ROWTYPE;
    v_store_country text;
    v_seller_id uuid;
    v_evaluation public.product_compliance_evaluations%ROWTYPE;
    v_current_snapshot jsonb;
    v_checks_count integer;
    v_expected_checks integer;
BEGIN
    -- 1. Authentification.
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentification requise.';
    END IF;

    -- 2. Permission administrative.
    IF NOT public.has_admin_permission('approve_products') THEN
        RAISE EXCEPTION 'Permission insuffisante.';
    END IF;

    -- 3. Verrouiller le produit.
    SELECT p.*
      INTO v_product
      FROM public.products p
     WHERE p.id = p_product_id
     FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Produit introuvable.';
    END IF;

    IF v_product.status <> 'pending' THEN
        RAISE EXCEPTION 'Seuls les produits en attente peuvent etre approuves.';
    END IF;

    -- 4. Verrouiller la boutique et recuperer le vendeur/pays.
    SELECT s.seller_id, s.country
      INTO v_seller_id, v_store_country
      FROM public.stores s
     WHERE s.id = v_product.store_id
     FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Boutique introuvable.';
    END IF;

    IF v_seller_id = auth.uid() THEN
        RAISE EXCEPTION 'Un vendeur ne peut pas approuver son propre produit.';
    END IF;

    -- 5. Recuperer la derniere evaluation globale.
    SELECT e.*
      INTO v_evaluation
      FROM public.product_compliance_evaluations e
     WHERE e.product_id = p_product_id
     ORDER BY e.checked_at DESC, e.id DESC
     LIMIT 1
     FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Approbation impossible : aucune evaluation globale disponible.';
    END IF;

    -- 6. Le resultat global doit etre strictement conforme.
    IF v_evaluation.result IS DISTINCT FROM 'compliant' THEN
        RAISE EXCEPTION 'Approbation impossible : resultat global non conforme ou necessitant une revue.';
    END IF;

    -- 7. Verifier que l'evaluation ne contient pas de controles
    -- rattaches a un autre produit.
    IF EXISTS (
        SELECT 1
          FROM public.product_compliance_checks c
         WHERE c.evaluation_id = v_evaluation.id
           AND c.product_id <> p_product_id
    ) THEN
        RAISE EXCEPTION 'Approbation impossible : incoherence entre evaluation et controles.';
    END IF;

    -- 8. Verifier le nombre attendu de controles.
    SELECT count(*)
      INTO v_checks_count
      FROM public.product_compliance_checks c
     WHERE c.product_id = p_product_id
       AND c.evaluation_id = v_evaluation.id;

    -- Le moteur cree un controle de secours si aucune regle ne s'applique.
    v_expected_checks := GREATEST(v_evaluation.rules_applied, 1);

    IF v_checks_count <> v_expected_checks THEN
        RAISE EXCEPTION 'Approbation impossible : evaluation incomplete.';
    END IF;

    -- 9. Tous les controles doivent etre strictement conformes.
    IF EXISTS (
        SELECT 1
          FROM public.product_compliance_checks c
         WHERE c.evaluation_id = v_evaluation.id
           AND c.product_id = p_product_id
           AND c.result IS DISTINCT FROM 'compliant'
    ) THEN
        RAISE EXCEPTION 'Approbation impossible : anomalie detectee dans les controles individuels.';
    END IF;

    -- 10. Reconstituer la photographie actuelle.
    v_current_snapshot := jsonb_build_object(
        'product', to_jsonb(v_product),
        'store_country', v_store_country
    );

    IF v_current_snapshot IS DISTINCT FROM v_evaluation.product_snapshot THEN
        RAISE EXCEPTION 'Approbation impossible : le produit ou le pays de la boutique a change depuis son evaluation.';
    END IF;

    -- 11. Verifier les controles administratifs.
    IF EXISTS (
        SELECT 1
          FROM public.product_administrative_controls pac
         WHERE pac.product_id = p_product_id
           AND pac.status = 'active'
    ) THEN
        RAISE EXCEPTION 'Approbation impossible : un controle administratif est actif.';
    END IF;

    -- 12. Aucune revue de moderation ne doit rester ouverte.
    IF EXISTS (
        SELECT 1
          FROM public.moderation_review_queue mrq
         WHERE mrq.product_id = p_product_id
           AND mrq.status IN ('pending', 'in_review', 'needs_info')
    ) THEN
        RAISE EXCEPTION 'Approbation impossible : une verification de moderation reste ouverte.';
    END IF;

    -- 13. Approuver le produit.
    UPDATE public.products
       SET status = 'active',
           rejection_reason = NULL,
           reviewed_by = auth.uid(),
           reviewed_at = now(),
           updated_at = now()
     WHERE id = p_product_id
       AND status = 'pending';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Seuls les produits en attente peuvent etre approuves.';
    END IF;

    RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.approve_product(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_product(uuid) TO authenticated, service_role;

COMMIT;
