class CreateClinicImplementationConsole < ActiveRecord::Migration[8.1]
  def up
    create_table :clinic_implementation_targets do |t|
      t.bigint :practice_id, null: false
      t.bigint :provisioned_by_user_id, null: false
      t.string :go_live_status, null: false, default: "pending", limit: 40
      t.timestamps
    end
    add_index :clinic_implementation_targets, :practice_id, unique: true
    add_foreign_key :clinic_implementation_targets, :clinic_practices, column: :practice_id,
      name: "fk_clinic_implementation_targets_practice"
    add_foreign_key :clinic_implementation_targets, :users, column: :provisioned_by_user_id,
      name: "fk_clinic_implementation_targets_operator"
    add_check_constraint :clinic_implementation_targets, "go_live_status = 'pending'",
      name: "clinic_implementation_targets_pending_only"

    execute <<~SQL
      CREATE FUNCTION clinic_implementation_targets_protect() RETURNS trigger
      LANGUAGE plpgsql AS $$
      BEGIN
        RAISE EXCEPTION 'Clinic implementation targets are immutable';
      END;
      $$;
      CREATE TRIGGER clinic_implementation_targets_protect
      BEFORE UPDATE OR DELETE ON clinic_implementation_targets
      FOR EACH ROW EXECUTE FUNCTION clinic_implementation_targets_protect();
    SQL

    create_table :clinic_implementation_provision_receipts do |t|
      t.bigint :actor_user_id, null: false
      t.bigint :practice_id, null: false
      t.string :request_key, null: false, limit: 100
      t.string :payload_digest, null: false, limit: 64
      t.timestamps
    end
    add_index :clinic_implementation_provision_receipts, [ :actor_user_id, :request_key ], unique: true,
      name: "clinic_implementation_provision_receipts_request"
    add_foreign_key :clinic_implementation_provision_receipts, :users, column: :actor_user_id,
      name: "fk_clinic_implementation_receipts_actor"
    add_foreign_key :clinic_implementation_provision_receipts, :clinic_practices, column: :practice_id,
      name: "fk_clinic_implementation_receipts_practice"
    add_foreign_key :clinic_implementation_provision_receipts, :clinic_implementation_targets,
      column: :practice_id, primary_key: :practice_id,
      name: "fk_clinic_implementation_receipts_target"
    add_check_constraint :clinic_implementation_provision_receipts,
      "length(trim(request_key)) BETWEEN 8 AND 100 AND payload_digest ~ '^[0-9a-f]{64}$'",
      name: "clinic_implementation_provision_receipts_valid_values"

    execute <<~SQL
      CREATE FUNCTION clinic_implementation_receipts_protect() RETURNS trigger
      LANGUAGE plpgsql AS $$
      BEGIN
        RAISE EXCEPTION 'Clinic implementation provision receipts are immutable';
      END;
      $$;
      CREATE TRIGGER clinic_implementation_receipts_protect
      BEFORE UPDATE OR DELETE ON clinic_implementation_provision_receipts
      FOR EACH ROW EXECUTE FUNCTION clinic_implementation_receipts_protect();
    SQL
  end

  def down
    execute "DROP TRIGGER IF EXISTS clinic_implementation_receipts_protect ON clinic_implementation_provision_receipts"
    execute "DROP FUNCTION IF EXISTS clinic_implementation_receipts_protect()"
    drop_table :clinic_implementation_provision_receipts
    execute "DROP TRIGGER IF EXISTS clinic_implementation_targets_protect ON clinic_implementation_targets"
    execute "DROP FUNCTION IF EXISTS clinic_implementation_targets_protect()"
    drop_table :clinic_implementation_targets
  end
end
