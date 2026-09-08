class CreateClinicPlatformConfiguration < ActiveRecord::Migration[8.1]
  def up
    create_table :clinic_configuration_versions do |t|
      t.bigint :practice_id, null: false
      t.integer :version_number, null: false
      t.string :profile_key, null: false, limit: 80
      t.string :registry_version, null: false, limit: 120
      t.jsonb :modules, null: false, default: {}
      t.jsonb :settings, null: false, default: {}
      t.text :reason, null: false
      t.column :activated_at, "timestamp(6) with time zone", null: false
      t.bigint :activated_by_user_id
      t.timestamps
    end

    add_index :clinic_configuration_versions, [ :practice_id, :version_number ], unique: true,
      name: "clinic_configuration_versions_sequence"
    add_index :clinic_configuration_versions, [ :id, :practice_id ], unique: true,
      name: "clinic_configuration_versions_tenant_identity"
    add_foreign_key :clinic_configuration_versions, :clinic_practices, column: :practice_id,
      name: "fk_clinic_configuration_versions_practice"
    add_foreign_key :clinic_configuration_versions, :users, column: :activated_by_user_id,
      name: "fk_clinic_configuration_versions_actor"
    add_check_constraint :clinic_configuration_versions,
      "version_number > 0 AND jsonb_typeof(modules) = 'object' AND jsonb_typeof(settings) = 'object' AND length(trim(profile_key)) > 0 AND length(trim(reason)) > 0",
      name: "clinic_configuration_versions_valid_values"

    add_column :clinic_practices, :active_configuration_version_id, :bigint
    add_column :clinic_appointments, :clinic_configuration_version_id, :bigint
    add_column :clinic_appointments, :scheduling_policy_key, :string, limit: 120
    add_column :clinic_appointments, :scheduling_policy_version, :integer

    execute <<~SQL
      INSERT INTO clinic_configuration_versions
        (practice_id, version_number, profile_key, registry_version, modules, settings, reason, activated_at, created_at, updated_at)
      SELECT id, 1, 'primary_care', 'meta-clinic-capabilities-v1',
        '{"patient_registry":true,"scheduling":true,"encounters":true,"billing":true,"memberships":true,"patient_portal":true,"inventory":true,"documents":true,"reminders":true,"staff_messaging":true,"scribe":true,"workforce":true,"reporting":true}'::jsonb,
        '{"scheduling":{"policy_key":"primary-care-standard","policy_version":1,"minimum_duration_minutes":10,"maximum_duration_minutes":180,"room_mode":"optional"}}'::jsonb,
        'Initial clinic configuration created during platform migration', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
      FROM clinic_practices;

      UPDATE clinic_practices practices
      SET active_configuration_version_id = versions.id
      FROM clinic_configuration_versions versions
      WHERE versions.practice_id = practices.id AND versions.version_number = 1;

      UPDATE clinic_appointments appointments
      SET clinic_configuration_version_id = practices.active_configuration_version_id,
          scheduling_policy_key = 'primary-care-standard',
          scheduling_policy_version = 1
      FROM clinic_practices practices
      WHERE practices.id = appointments.practice_id;
    SQL

    add_index :clinic_practices, [ :active_configuration_version_id, :id ], unique: true,
      name: "clinic_practices_active_configuration_tenant"
    add_foreign_key :clinic_practices, :clinic_configuration_versions,
      column: [ :active_configuration_version_id, :id ], primary_key: [ :id, :practice_id ],
      name: "fk_clinic_practices_active_configuration"
    add_foreign_key :clinic_appointments, :clinic_configuration_versions,
      column: [ :clinic_configuration_version_id, :practice_id ], primary_key: [ :id, :practice_id ],
      name: "fk_clinic_appointments_configuration"
    add_check_constraint :clinic_appointments,
      "(clinic_configuration_version_id IS NULL AND scheduling_policy_key IS NULL AND scheduling_policy_version IS NULL) OR (clinic_configuration_version_id IS NOT NULL AND length(trim(scheduling_policy_key)) > 0 AND scheduling_policy_version > 0)",
      name: "clinic_appointments_configuration_snapshot"

    execute <<~SQL
      CREATE FUNCTION clinic_configuration_versions_protect() RETURNS trigger
      LANGUAGE plpgsql AS $$
      BEGIN
        RAISE EXCEPTION 'Clinic configuration history is immutable';
      END;
      $$;
      CREATE TRIGGER clinic_configuration_versions_protect
      BEFORE UPDATE OR DELETE ON clinic_configuration_versions
      FOR EACH ROW EXECUTE FUNCTION clinic_configuration_versions_protect();
    SQL
  end

  def down
    execute "DROP TRIGGER IF EXISTS clinic_configuration_versions_protect ON clinic_configuration_versions"
    execute "DROP FUNCTION IF EXISTS clinic_configuration_versions_protect()"
    remove_check_constraint :clinic_appointments, name: "clinic_appointments_configuration_snapshot"
    remove_foreign_key :clinic_appointments, name: "fk_clinic_appointments_configuration"
    remove_foreign_key :clinic_practices, name: "fk_clinic_practices_active_configuration"
    remove_column :clinic_appointments, :scheduling_policy_version
    remove_column :clinic_appointments, :scheduling_policy_key
    remove_column :clinic_appointments, :clinic_configuration_version_id
    remove_column :clinic_practices, :active_configuration_version_id
    drop_table :clinic_configuration_versions
  end
end
