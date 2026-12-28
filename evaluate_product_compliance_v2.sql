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
    v_auto_max numeric;
    v_reinforced_max numeric;
    v_human_min numeric;

    v_rule_version_id uuid;
    v_queue_reason text;
    v_queue_priority integer := 3;
    v_rule_requires_review boolean;
    v_rule_reject boolean;
BEGIN
    -- 1. Authentification obligatoire.
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentification obligatoire'
            USING ERRCODE = '42501';
    END IF;

    -- 2. Charger le produit et sa boutique.
    SELECT *
      INTO v_product
      FROM public.products
     WHERE id = p_product_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Produit introuvable';
    END IF;

    SELECT *
      INTO v_store
      FROM public.stores
     WHERE id = v_product.store_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Boutique introuvable';
    END IF;

    -- 3. Vérifier les droits.
    v_admin := public.has_admin_permission('manage_moderation_queue');

    IF v_admin THEN
        v_actor_type := 'admin';
    ELSIF v_store.seller_id = auth.uid() THEN
        v_actor_type := 'seller';
    ELSE
        RAISE EXCEPTION 'Accès non autorisé à ce produit'
            USING ERRCODE = '42501';
    END IF;

    -- 4. Contrôles administratifs actifs.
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

    -- 5. Parcourir les règles applicables.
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

        -- 5a. Champs obligatoires.
        IF jsonb_typeof(v_required) = 'array' THEN
            FOR v_field IN
                SELECT jsonb_array_elements_text(v_required)
            LOOP
                v_value := CASE v_field
                    WHEN 'name' THEN v_product.name
                    WHEN 'description' THEN v_product.description
                    WHEN 'price' THEN v_product.price::text
                    WHEN 'category' THEN v_product.category
                    WHEN 'image_urls' THEN
                        CASE
                            WHEN COALESCE(array_length(v_product.image_urls, 1), 0) > 0
                            THEN 'present'
                            ELSE NULL
                        END
                    ELSE NULL
                END;

                IF v_value IS NULL OR length(trim(v_value)) = 0 THEN
                    v_rule_score := v_rule_score + 15;
                    v_rule_findings := v_rule_findings || jsonb_build_array(
                        jsonb_build_object('type', 'missing_field', 'field', v_field)
                    );
                END IF;
            END LOOP;
        END IF;        -- 5b. Image obligatoire.
        IF v_rule.configuration->>'image_required' = 'true'
           AND COALESCE(array_length(v_product.image_urls, 1), 0) = 0
        THEN
            v_rule_score := v_rule_score + 15;
            v_rule_findings := v_rule_findings || jsonb_build_array(
                jsonb_build_object('type', 'missing_image')
            );
        END IF;

        -- 5c. Termes interdits.
        IF jsonb_typeof(v_prohibited) = 'array' THEN
            FOR v_term IN
                SELECT jsonb_array_elements_text(v_prohibited)
            LOOP
                IF lower(COALESCE(v_product.name, '') || ' ' ||
                         COALESCE(v_product.description, ''))
                   LIKE '%' || lower(v_term) || '%'
                THEN
                    v_rule_score := v_rule_score + 40;
                    v_rule_findings := v_rule_findings || jsonb_build_array(
                        jsonb_build_object('type', 'prohibited_term', 'term', v_term)
                    );
                    v_rule_reject := true;
                END IF;
            END LOOP;
        END IF;

        -- 5d. Termes suspects.
        IF jsonb_typeof(v_suspicious) = 'array' THEN
            FOR v_term IN
                SELECT jsonb_array_elements_text(v_suspicious)
            LOOP
                IF lower(COALESCE(v_product.name, '') || ' ' ||
                         COALESCE(v_product.description, ''))
                   LIKE '%' || lower(v_term) || '%'
                THEN
                    v_rule_score := v_rule_score + 15;
                    v_rule_findings := v_rule_findings || jsonb_build_array(
                        jsonb_build_object('type', 'suspicious_term', 'term', v_term)
                    );
                END IF;
            END LOOP;
        END IF;

        -- 5e. Catégories interdites et listes blanches.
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

        -- 5f. Limites de prix.
        IF jsonb_typeof(v_rule.configuration->'price_limits') = 'object' THEN
            v_minimum := NULLIF(v_rule.configuration->'price_limits'->>'minimum', '')::numeric;
            v_maximum := NULLIF(v_rule.configuration->'price_limits'->>'maximum', '')::numeric;
            v_limit_action := COALESCE(
                v_rule.configuration->'price_limits'->>'action',
                'review'
            );

            IF (v_minimum IS NOT NULL AND v_product.price < v_minimum)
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

        -- 5g. Justificatifs : vérification humaine obligatoire.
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

        -- 5h. Seuils de risque.
        v_auto_max := COALESCE(
            (v_rule.configuration->'risk_thresholds'->>'automatic_max')::numeric, 20
        );
        v_reinforced_max := COALESCE(
            (v_rule.configuration->'risk_thresholds'->>'reinforced_max')::numeric, 50
        );
        v_human_min := COALESCE(
            (v_rule.configuration->'risk_thresholds'->>'human_review_min')::numeric, 70
        );

        v_rule_score := LEAST(100, v_rule_score);

        -- Une action reject signale une non-conformité à examiner humainement.
        IF v_rule.action = 'reject'
           AND jsonb_array_length(v_rule_findings) > 0
        THEN
            v_rule_reject := true;
        END IF;

        -- Le niveau human impose toujours une intervention humaine.
        IF v_rule.control_level = 'human'
           OR v_rule_score >= v_human_min
        THEN
            v_rule_requires_review := true;

        -- Une action review impose une revue en présence d'anomalies.
        ELSIF v_rule.action = 'review'
              AND jsonb_array_length(v_rule_findings) > 0
        THEN
            v_rule_requires_review := true;

        -- Le niveau reinforced impose toujours une revue.
        ELSIF v_rule.control_level = 'reinforced' THEN
            v_rule_requires_review := true;

        -- Les seuils de risque s'appliquent à toutes les actions,
        -- y compris allow.
        ELSIF v_rule_score > v_auto_max THEN
            v_rule_requires_review := true;
        END IF;

        -- 5i. Déterminer le résultat de cette règle.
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

        -- 5j. Ajouter les anomalies au rapport général.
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

        -- 5k. Enregistrer le résultat de chaque règle.
        INSERT INTO public.product_compliance_checks (
            product_id,
            rule_version_id,
            result,
            risk_score,
            findings,
            engine
        )
        VALUES (
            p_product_id,
            v_rule_version_id,
            v_rule_result,
            v_rule_score,
            v_rule_findings,
            'rules'
        );
    END LOOP;

    -- 6. Aucune règle applicable : revue humaine obligatoire.
    IF v_total_rules = 0 THEN
        v_result := 'review_required';

        v_findings := v_findings || jsonb_build_array(
            jsonb_build_object(
                'type', 'no_applicable_moderation_rule',
                'message', 'Aucune règle active applicable : validation humaine obligatoire.'
            )
        );

        INSERT INTO public.product_compliance_checks (
            product_id,
            rule_version_id,
            result,
            risk_score,
            findings,
            engine
        )
        VALUES (
            p_product_id,
            NULL,
            'review_required',
            0,
            jsonb_build_array(
                jsonb_build_object('type', 'no_applicable_moderation_rule')
            ),
            'rules'
        );
    END IF;

    -- 7. Un contrôle administratif actif impose une revue humaine.
    IF v_has_admin_control AND v_result <> 'non_compliant' THEN
        v_result := 'review_required';
    END IF;    -- 8. Alimenter la file de modération.
    IF v_result IN ('review_required', 'non_compliant') THEN
        v_queue_reason := CASE
            WHEN v_has_admin_control THEN 'Contrôle administratif actif ; '
            ELSE ''
        END || CASE
            WHEN v_total_rules = 0 THEN 'Aucune règle de modération applicable.'
            WHEN v_result = 'non_compliant' THEN 'Anomalie(s) nécessitant une décision humaine.'
            ELSE 'Contrôle humain requis par les règles de modération.'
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

    -- 9. Enregistrer l'historique.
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
        'Analyse de conformité effectuée',
        jsonb_build_object(
            'result', v_result,
            'risk_score', v_score,
            'rules_applied', v_total_rules,
            'administrative_control_active', v_has_admin_control,
            'findings', v_findings
        )
    );

    -- 10. Retourner le rapport sans modifier le statut du produit.
    RETURN jsonb_build_object(
        'product_id', p_product_id,
        'result', v_result,
        'risk_score', v_score,
        'rules_applied', v_total_rules,
        'administrative_control_active', v_has_admin_control,
        'review_queue_updated',
            v_result IN ('review_required', 'non_compliant'),
        'status_modified', false,
        'findings', v_findings
    );
END;
$function$;
