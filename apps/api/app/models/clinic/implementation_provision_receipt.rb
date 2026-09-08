module Clinic
  class ImplementationProvisionReceipt < ApplicationRecord
    self.table_name = "clinic_implementation_provision_receipts"
    include AppendOnly

    belongs_to :actor, class_name: "User", foreign_key: :actor_user_id
    belongs_to :practice, class_name: "Clinic::Practice"

    validates :request_key, presence: true, length: { in: 8..100 }, uniqueness: { scope: :actor_user_id }
    validates :payload_digest, presence: true, format: { with: /\A[0-9a-f]{64}\z/ }
  end
end
