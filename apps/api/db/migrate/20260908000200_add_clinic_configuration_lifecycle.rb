class AddClinicConfigurationLifecycle < ActiveRecord::Migration[8.1]
  def up
    # The table has an immutable-row trigger, so use a metadata/default-backed
    # add rather than issuing an UPDATE against retained configuration history.
    add_column :clinic_configuration_versions, :lifecycle_state, :string,
      limit: 20, null: false, default: "finalized"
    change_column_default :clinic_configuration_versions, :lifecycle_state,
      from: "finalized", to: "draft"
    add_check_constraint :clinic_configuration_versions,
      "lifecycle_state IN ('draft', 'finalized')",
      name: "clinic_configuration_versions_lifecycle"
  end

  def down
    remove_check_constraint :clinic_configuration_versions,
      name: "clinic_configuration_versions_lifecycle"
    remove_column :clinic_configuration_versions, :lifecycle_state
  end
end
