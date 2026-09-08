module Clinic
  module Implementation
    class ExecuteSiteOperation
      class Conflict < StandardError; end

      Outcome = Data.define(:site, :receipt, :replayed, :committed_updated_at, :committed_payload)

      OPERATIONS = %w[site.create site.update].freeze
      DIGEST_ALGORITHM = Clinic::Idempotency::LEGACY_DIGEST_ALGORITHM
      REQUEST_KEY_PATTERN = /\A[a-zA-Z0-9][a-zA-Z0-9_.:-]{7,99}\z/
      AUDIT_ACTIONS = {
        "site.create" => "implementation.site.create",
        "site.update" => "implementation.site.update"
      }.freeze

      def self.call(target:, actor:, operation_code:, request_key:, attributes:, site: nil,
        expected_updated_at: nil)
        new(
          target: target,
          actor: actor,
          operation_code: operation_code,
          request_key: request_key,
          attributes: attributes,
          site: site,
          expected_updated_at: expected_updated_at
        ).call
      end

      def initialize(target:, actor:, operation_code:, request_key:, attributes:, site:, expected_updated_at:)
        @target = target
        @actor = actor
        @operation_code = operation_code
        @request_key = request_key
        @raw_attributes = attributes
        @site = site
        @expected_updated_at = expected_updated_at
      end

      def call
        validate_invocation!
        attributes = normalized_attributes
        payload_digest = digest(attributes)

        ApplicationRecord.transaction do
          practice = Clinic::Practice.lock.find(@target.practice_id)
          locked_actor = Authority.authorize_locked!(practice: practice, actor: @actor)
          target = ImplementationTarget.find_by!(id: @target.id, practice_id: practice.id)
          lock_request!(target.id, locked_actor.id, @request_key)

          receipt = ImplementationSiteOperationReceipt.find_by(
            implementation_target_id: target.id,
            actor_user_id: locked_actor.id,
            request_key: @request_key
          )
          next replay(receipt, practice, payload_digest) if receipt

          site = Facilities::WriteSite.call(
            practice: practice,
            actor: locked_actor,
            authorization: authorized_writer(practice, locked_actor),
            attributes: attributes,
            site: @site,
            expected_updated_at: @expected_updated_at
          )
          committed_updated_at = site.updated_at
          committed_payload = serialize_site(site)
          receipt = ImplementationSiteOperationReceipt.create!(
            implementation_target: target,
            practice: practice,
            actor: locked_actor,
            site: site,
            operation_code: @operation_code,
            request_key: @request_key,
            payload_digest: payload_digest,
            digest_algorithm: DIGEST_ALGORITHM,
            committed_site_payload: committed_payload,
            committed_site_updated_at: committed_updated_at
          )
          AuditRecorder.record!(
            practice: practice,
            actor: locked_actor,
            action_code: AUDIT_ACTIONS.fetch(@operation_code),
            outcome: :committed,
            resource_version_ref: "clinic-site:#{site.id}:#{committed_updated_at.utc.iso8601(6)}"
          )
          Outcome.new(
            site: site,
            receipt: receipt,
            replayed: false,
            committed_updated_at: committed_updated_at,
            committed_payload: receipt.committed_site_payload
          )
        end
      end

      private

      def validate_invocation!
        unless @target.is_a?(ImplementationTarget) && @target.persisted?
          raise ArgumentError, "A persisted clinic implementation target is required."
        end
        raise ArgumentError, "An authenticated implementation actor is required." unless @actor.is_a?(User) && @actor.persisted?
        raise ArgumentError, "The site operation is invalid." unless OPERATIONS.include?(@operation_code)
        raise ArgumentError, "The request key is invalid." unless @request_key.is_a?(String) && @request_key.match?(REQUEST_KEY_PATTERN)
        unless @raw_attributes.respond_to?(:to_unsafe_h) || @raw_attributes.is_a?(Hash)
          raise ArgumentError, "site must be an object."
        end

        if @operation_code == "site.create"
          raise ArgumentError, "A create operation cannot identify an existing facility." if @site
          raise ArgumentError, "A create operation cannot include an expected timestamp." if @expected_updated_at
        else
          unless @site.is_a?(Clinic::Site) && @site.persisted?
            raise ArgumentError, "An existing facility is required for an update operation."
          end
          raise ArgumentError, "An expected update timestamp is required." if @expected_updated_at.nil?
        end
      end

      def normalized_attributes
        value = @raw_attributes.respond_to?(:to_unsafe_h) ? @raw_attributes.to_unsafe_h : @raw_attributes
        value.to_h
      end

      def digest(attributes)
        Clinic::Idempotency.payload_digest(
          {
            operation_code: @operation_code,
            implementation_target_id: @target.id,
            practice_id: @target.practice_id,
            site_id: @site&.id,
            expected_updated_at: @expected_updated_at,
            attributes: attributes
          },
          algorithm: DIGEST_ALGORITHM
        )
      rescue Clinic::Idempotency::InvalidRequest
        raise ArgumentError, "The facility operation payload is not supported."
      end

      def lock_request!(target_id, actor_id, request_key)
        connection = ApplicationRecord.connection
        lock_key = "clinic-implementation-site:#{target_id}:#{actor_id}:#{request_key}"
        connection.execute("SELECT pg_advisory_xact_lock(hashtextextended(#{connection.quote(lock_key)}, 0))")
      end

      def replay(receipt, practice, payload_digest)
        same_operation = receipt.operation_code == @operation_code
        same_digest = ActiveSupport::SecurityUtils.secure_compare(receipt.payload_digest, payload_digest)
        unless same_operation && receipt.digest_algorithm == DIGEST_ALGORITHM && same_digest
          raise Conflict, "That request key was already used for a different facility operation."
        end

        site = Clinic::Site.find_by!(practice_id: practice.id, id: receipt.site_id)
        Outcome.new(
          site: site,
          receipt: receipt,
          replayed: true,
          committed_updated_at: receipt.committed_site_updated_at,
          committed_payload: receipt.committed_site_payload
        )
      end

      def serialize_site(site)
        Clinic::FacilitySerializer.site(site, detail: true)
          .merge(updated_at: site.updated_at.utc.iso8601(6)).deep_stringify_keys
      end

      def authorized_writer(authorized_practice, authorized_actor)
        lambda do |practice:, actor:, action:|
          authorized = action == Facilities::WriteSite::ACTION &&
            practice.id == authorized_practice.id && actor.id == authorized_actor.id
          raise Clinic::Authorization::Denied, "Facility setup was not authorized." unless authorized

          authorized_actor
        end
      end
    end
  end
end
