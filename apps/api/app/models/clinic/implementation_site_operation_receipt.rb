module Clinic
  class ImplementationSiteOperationReceipt < ApplicationRecord
    self.table_name = "clinic_implementation_site_operation_receipts"
    include AppendOnly

    belongs_to :implementation_target, class_name: "Clinic::ImplementationTarget"
    belongs_to :practice, class_name: "Clinic::Practice"
    belongs_to :actor, class_name: "User", foreign_key: :actor_user_id
    belongs_to :site, class_name: "Clinic::Site"

    validates :operation_code, inclusion: { in: %w[site.create site.update] }
    validates :request_key, presence: true, length: { in: 8..100 },
      format: { with: /\A[a-zA-Z0-9][a-zA-Z0-9_.:-]*\z/ },
      uniqueness: { scope: %i[implementation_target_id actor_user_id] }
    validates :payload_digest, presence: true, format: { with: /\A[0-9a-f]{64}\z/ }
    validates :digest_algorithm, inclusion: { in: %w[sha256-v0] }
    validates :committed_site_payload, presence: true
    validates :committed_site_updated_at, presence: true
    validate :target_and_site_belong_to_practice
    validate :committed_payload_is_an_object

    private

    def target_and_site_belong_to_practice
      if implementation_target && implementation_target.practice_id != practice_id
        errors.add(:implementation_target, "must belong to this practice")
      end
      errors.add(:site, "must belong to this practice") if site && site.practice_id != practice_id
    end

    def committed_payload_is_an_object
      return if committed_site_payload.is_a?(Hash)

      errors.add(:committed_site_payload, "must be an object")
    end
  end
end
