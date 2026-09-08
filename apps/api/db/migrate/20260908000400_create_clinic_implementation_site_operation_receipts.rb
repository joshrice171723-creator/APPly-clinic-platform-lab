class CreateClinicImplementationSiteOperationReceipts < ActiveRecord::Migration[8.1]
  def up
    add_index :clinic_implementation_targets, [ :id, :practice_id ], unique: true,
      name: "clinic_implementation_targets_tenant_identity"

    create_table :clinic_implementation_site_operation_receipts do |t|
      t.bigint :implementation_target_id, null: false
      t.bigint :practice_id, null: false
      t.bigint :actor_user_id, null: false
      t.bigint :site_id, null: false
      t.string :operation_code, null: false, limit: 120
      t.string :request_key, null: false, limit: 100
      t.string :payload_digest, null: false, limit: 64
      t.string :digest_algorithm, null: false, limit: 40, default: "sha256-v0"
      t.datetime :committed_site_updated_at, null: false, precision: 6
      t.timestamps
    end

    add_index :clinic_implementation_site_operation_receipts,
      [ :implementation_target_id, :actor_user_id, :request_key ], unique: true,
      name: "clinic_impl_site_receipts_request"
    add_index :clinic_implementation_site_operation_receipts, [ :practice_id, :id ], unique: true,
      name: "clinic_impl_site_receipts_practice_id"

    add_foreign_key :clinic_implementation_site_operation_receipts, :clinic_implementation_targets,
      column: [ :implementation_target_id, :practice_id ], primary_key: [ :id, :practice_id ],
      name: "fk_impl_site_receipts_target"
    add_foreign_key :clinic_implementation_site_operation_receipts, :clinic_practices,
      column: :practice_id, name: "fk_impl_site_receipts_practice"
    add_foreign_key :clinic_implementation_site_operation_receipts, :users,
      column: :actor_user_id, name: "fk_impl_site_receipts_actor"
    add_foreign_key :clinic_implementation_site_operation_receipts, :clinic_sites,
      column: [ :practice_id, :site_id ], primary_key: [ :practice_id, :id ],
      name: "fk_impl_site_receipts_site"

    add_check_constraint :clinic_implementation_site_operation_receipts,
      "operation_code IN ('site.create', 'site.update')",
      name: "clinic_impl_site_receipts_operation"
    add_check_constraint :clinic_implementation_site_operation_receipts,
      "request_key ~ '^[a-zA-Z0-9][a-zA-Z0-9_.:-]{7,99}$' " \
        "AND payload_digest ~ '^[0-9a-f]{64}$' " \
        "AND digest_algorithm = 'sha256-v0'",
      name: "clinic_impl_site_receipts_valid_values"

    execute <<~SQL
      CREATE FUNCTION clinic_implementation_site_receipts_protect() RETURNS trigger
      LANGUAGE plpgsql AS $$
      BEGIN
        RAISE EXCEPTION 'Clinic implementation site operation receipts are immutable';
      END;
      $$;
      CREATE TRIGGER clinic_implementation_site_receipts_protect
      BEFORE UPDATE OR DELETE ON clinic_implementation_site_operation_receipts
      FOR EACH ROW EXECUTE FUNCTION clinic_implementation_site_receipts_protect();
    SQL
  end

  def down
    execute <<~SQL
      DROP TRIGGER IF EXISTS clinic_implementation_site_receipts_protect
        ON clinic_implementation_site_operation_receipts;
      DROP FUNCTION IF EXISTS clinic_implementation_site_receipts_protect();
    SQL
    drop_table :clinic_implementation_site_operation_receipts
    remove_index :clinic_implementation_targets, name: "clinic_implementation_targets_tenant_identity"
  end
end
