require "digest"

module Clinic
  module Implementation
    class ProvisionPractice
      class Conflict < StandardError; end

      Result = Data.define(:practice, :target, :replayed)

      def self.call(actor:, name:, timezone:, idempotency_key:)
        attributes = normalized_attributes(name: name, timezone: timezone)
        raise ArgumentError, "Idempotency key must be a string." unless idempotency_key.is_a?(String)

        request_key = idempotency_key.strip
        unless request_key.length.between?(8, 100)
          raise ArgumentError, "Idempotency key must be between 8 and 100 characters."
        end
        payload_digest = Digest::SHA256.hexdigest(JSON.generate(attributes))

        ApplicationRecord.transaction do
          locked_actor = Authority.authorize_locked!(actor: actor)
          receipt = ImplementationProvisionReceipt.find_by(
            actor_user_id: locked_actor.id,
            request_key: request_key
          )
          if receipt
            unless ActiveSupport::SecurityUtils.secure_compare(receipt.payload_digest, payload_digest)
              raise Conflict, "That idempotency key was already used for different clinic details."
            end

            practice = Practice.find(receipt.practice_id)
            return Result.new(practice: practice, target: ImplementationTarget.find_by!(practice: practice), replayed: true)
          end

          practice = Practice.new(attributes)
          practice.initial_profile_key = "primary_care"
          practice.initial_configuration_lifecycle_state = "draft"
          practice.save!
          target = ImplementationTarget.create!(
            practice: practice,
            provisioned_by: locked_actor,
            go_live_status: "pending"
          )
          ImplementationProvisionReceipt.create!(
            actor: locked_actor,
            practice: practice,
            request_key: request_key,
            payload_digest: payload_digest
          )
          AuditRecorder.record!(
            practice: practice,
            actor: locked_actor,
            action_code: "implementation.practice.provision",
            outcome: :committed,
            resource_version_ref: "clinic-implementation-target:#{target.id}:pending"
          )
          Result.new(practice: practice, target: target, replayed: false)
        end
      end

      def self.normalized_attributes(name:, timezone:)
        raise ArgumentError, "Clinic name must be a string." unless name.is_a?(String)
        raise ArgumentError, "Clinic timezone must be a string." unless timezone.is_a?(String)

        normalized_name = name.strip
        normalized_timezone = timezone.strip
        raise ArgumentError, "Clinic name is required." if normalized_name.blank?
        raise ArgumentError, "Clinic timezone is required." if normalized_timezone.blank?

        { name: normalized_name, timezone: normalized_timezone }
      end
      private_class_method :normalized_attributes
    end
  end
end
