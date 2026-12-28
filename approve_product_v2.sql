CREATE OR REPLACE FUNCTION public.approve_product(p_product_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_seller_id uuid;
    v_compliance_result text;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentification requise.';
    END IF;

    IF NOT public.has_admin_permission('approve_products') THEN
        RAISE EXCEPTION 'Permission insuffisante.';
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

    IF v_seller_id = auth.uid() THEN
        RAISE EXCEPTION 'Un vendeur ne peut pas approuver son propre produit.';
    END IF;

    SELECT pcc.result
    INTO v_compliance_result
    FROM public.product_compliance_checks pcc
    WHERE pcc.product_id = p_product_id
    ORDER BY pcc.checked_at DESC, pcc.id DESC
    LIMIT 1;

    IF NOT FOUND OR v_compliance_result IS DISTINCT FROM 'compliant' THEN
        RAISE EXCEPTION 'Approbation impossible : le dernier contrôle de conformité doit être compliant.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.product_administrative_controls pac
        WHERE pac.product_id = p_product_id
          AND pac.status = 'active'
    ) THEN
        RAISE EXCEPTION 'Approbation impossible : un contrôle administratif est actif.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.moderation_review_queue mrq
        WHERE mrq.product_id = p_product_id
          AND mrq.status IN ('pending', 'in_review', 'needs_info')
    ) THEN
        RAISE EXCEPTION 'Approbation impossible : une vérification de modération reste ouverte.';
    END IF;

    UPDATE public.products
    SET status = 'active',
        rejection_reason = NULL,
        reviewed_by = auth.uid(),
        reviewed_at = now(),
        updated_at = now()
    WHERE id = p_product_id
      AND status = 'pending';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Seuls les produits en attente peuvent être approuvés.';
    END IF;

    RETURN true;
END;
$function$;
