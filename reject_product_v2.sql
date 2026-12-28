CREATE OR REPLACE FUNCTION public.reject_product(
    p_product_id uuid,
    p_rejection_reason text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_seller_id uuid;
    v_actor_id uuid;
    v_reason text;
BEGIN
    v_actor_id := auth.uid();

    IF v_actor_id IS NULL THEN
        RAISE EXCEPTION 'Authentification requise.';
    END IF;

    IF NOT public.has_admin_permission('reject_products') THEN
        RAISE EXCEPTION 'Permission insuffisante.';
    END IF;

    v_reason := trim(p_rejection_reason);

    IF v_reason IS NULL OR length(v_reason) = 0 THEN
        RAISE EXCEPTION 'Le motif du rejet est obligatoire.';
    END IF;

    SELECT s.seller_id
    INTO v_seller_id
    FROM public.products p
    JOIN public.stores s ON s.id = p.store_id
    WHERE p.id = p_product_id
    FOR UPDATE OF p;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Produit introuvable.';
    END IF;

    IF v_seller_id = v_actor_id THEN
        RAISE EXCEPTION 'Un vendeur ne peut pas rejeter son propre produit.';
    END IF;

    UPDATE public.products
    SET
        status = 'rejected',
        rejection_reason = v_reason,
        reviewed_by = v_actor_id,
        reviewed_at = now(),
        updated_at = now()
    WHERE id = p_product_id
      AND status = 'pending';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Seuls les produits en attente peuvent être rejetés.';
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
        p_product_id,
        v_actor_id,
        'admin',
        'product_rejected',
        v_reason,
        jsonb_build_object(
            'previous_status', 'pending',
            'new_status', 'rejected',
            'action', 'administrative_rejection'
        ),
        now()
    );

    RETURN true;
END;
$function$;
