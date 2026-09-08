class AddCommittedSitePayloadToImplementationSiteReceipts < ActiveRecord::Migration[8.1]
  TABLE = :clinic_implementation_site_operation_receipts

  def up
    add_column TABLE, :committed_site_payload, :jsonb
    execute <<~SQL
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM clinic_implementation_site_operation_receipts
          WHERE committed_site_payload IS NULL
        ) THEN
          RAISE EXCEPTION
            'Existing implementation site receipts cannot be assigned an exact committed payload';
        END IF;
      END;
      $$;
    SQL
    change_column_null TABLE, :committed_site_payload, false
    add_check_constraint TABLE, "jsonb_typeof(committed_site_payload) = 'object'",
      name: "clinic_impl_site_receipts_payload_object"
  end

  def down
    remove_check_constraint TABLE, name: "clinic_impl_site_receipts_payload_object"
    remove_column TABLE, :committed_site_payload
  end
end
