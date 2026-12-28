CREATE OR REPLACE FUNCTION public.suspend_product(
    p_product_id uuid,
    p_suspension_reason text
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
    -- Vérifier l'authentification
    v_actor_id := auth.uid();

    IF v_actor_id IS NULL THEN
        RAISE EXCEPTION 'Authentification requise.';
    END IF;

    -- Vérifier la permission administrative
    IF NOT public.has_admin_permission('suspend_products') THEN
        RAISE EXCEPTION 'Permission insuffisante.';
    END IF;

    -- Exiger un motif non vide
    v_reason := trim(p_suspension_reason);

    IF v_reason IS NULL OR length(v_reason) = 0 THEN
        RAISE EXCEPTION 'Le motif de suspension est obligatoire.';
    END IF;

    -- Identifier le vendeur et verrouiller le produit
    SELECT s.seller_id
    INTO v_seller_id
    FROM public.products p
    JOIN public.stores s ON s.id = p.store_id
    WHERE p.id = p_product_id
    FOR UPDATE OF p;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Produit introuvable.';
    END IF;

    -- Empêcher l'auto-suspension
    IF v_seller_id = v_actor_id THEN
        RAISE EXCEPTION 'Un vendeur ne peut pas suspendre son propre produit.';
    END IF;

    -- Suspendre uniquement un produit actif
    UPDATE public.products
    SET
        status = 'suspended',
        reviewed_by = v_actor_id,
        reviewed_at = now(),
        updated_at = now()
    WHERE id = p_product_id
      AND status = 'active';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Seuls les produits actifs peuvent être suspendus.';
    END IF;

    -- Enregistrer la décision dans l'historique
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
        'product_suspended',
        v_reason,
        jsonb_build_object(
            'previous_status', 'active',
            'new_status', 'suspended',
            'action', 'administrative_suspension'
        ),
        now()
    );

    RETURN true;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.suspend_product(uuid, text)
TO authenticated, service_role, postgres;
