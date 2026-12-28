CREATE OR REPLACE FUNCTION public.submit_product_for_review(p_product_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog'
AS $function$
DECLARE
    v_user_id uuid;
    v_product_id uuid;
    v_evaluation jsonb;
BEGIN
    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Vous devez être connecté.';
    END IF;

    UPDATE public.products p
    SET
        status = 'pending',
        rejection_reason = NULL,
        reviewed_by = NULL,
        reviewed_at = NULL,
        updated_at = now()
    WHERE p.id = p_product_id
      AND p.status IN ('draft', 'rejected')
      AND EXISTS (
          SELECT 1
          FROM public.stores s
          WHERE s.id = p.store_id
            AND s.seller_id = v_user_id
            AND s.status = 'active'
      )
    RETURNING p.id INTO v_product_id;

    IF v_product_id IS NULL THEN
        RAISE EXCEPTION
            'Produit introuvable, non modifiable ou boutique inactive.';
    END IF;

    v_evaluation :=
        public.evaluate_product_compliance(v_product_id);

    IF v_evaluation IS NULL
       OR v_evaluation->>'result' NOT IN (
           'compliant',
           'review_required',
           'non_compliant'
       ) THEN
        RAISE EXCEPTION
            'Évaluation de conformité impossible. Soumission annulée.';
    END IF;

    INSERT INTO public.product_moderation_history (
        product_id,
        actor_id,
        actor_type,
        event_type,
        reason,
        details,
        created_at
    )
    VALUES (
        v_product_id,
        v_user_id,
        'seller',
        'product_submitted_for_review',
        'Soumission du produit pour contrôle de conformité.',
        jsonb_build_object(
            'compliance_result', v_evaluation->>'result',
            'risk_score', v_evaluation->'risk_score'
        ),
        now()
    );

    RETURN true;
END;
$function$;
