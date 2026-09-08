module Clinic
  class ImplementationTarget < ApplicationRecord
    self.table_name = "clinic_implementation_targets"
    include AppendOnly

    belongs_to :practice, class_name: "Clinic::Practice"
    belongs_to :provisioned_by, class_name: "User", foreign_key: :provisioned_by_user_id
    has_many :site_operation_receipts, class_name: "Clinic::ImplementationSiteOperationReceipt",
      dependent: :restrict_with_error

    validates :practice_id, uniqueness: true
    validates :go_live_status, inclusion: { in: %w[pending] }

    def blocks_operational_writes?
      true
    end
  end
end
