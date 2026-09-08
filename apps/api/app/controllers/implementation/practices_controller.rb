module Implementation
  class PracticesController < ApplicationController
    include Clinic::Api::RequestParameters
    wrap_parameters false

    before_action :require_member
    before_action :require_implementation_authority
    before_action :load_target, except: %i[index create]

    rescue_from Clinic::Authorization::Denied do |error|
      render json: { error: error.message }, status: :forbidden
    end
    rescue_from Clinic::Implementation::ProvisionPractice::Conflict do |error|
      render json: { error: error.message, code: "idempotency_conflict" }, status: :conflict
    end
    rescue_from Clinic::Platform::ChangeConfiguration::Finalized do |error|
      render json: { error: error.message, code: "configuration_finalized" }, status: :unprocessable_entity
    end
    rescue_from ActiveRecord::StaleObjectError do
      render json: { error: "This clinic setup changed. Reload before trying again.", code: "stale_record" },
        status: :conflict
    end
    rescue_from Clinic::AuditRecorder::Unavailable do
      render json: { error: "The clinic audit service is unavailable. Try again later.", code: "audit_unavailable" },
        status: :service_unavailable
    end
    rescue_from Clinic::Api::RequestParameters::Invalid do |error|
      render json: { error: error.message, code: "invalid_request", field: error.field }, status: :bad_request
    end
    rescue_from ActiveRecord::RecordInvalid do |error|
      render json: { error: error.record.errors.full_messages.to_sentence, code: "invalid_record" },
        status: :unprocessable_entity
    end
    rescue_from ArgumentError do |error|
      render json: { error: error.message, code: "invalid_request" }, status: :unprocessable_entity
    end

    def index
      targets = Clinic::ImplementationTarget.includes(practice: :active_configuration_version)
        .order(updated_at: :desc, id: :desc).limit(100)
      render json: {
        schema_version: "meta-clinic-implementation-v1",
        can_access_implementation: true,
        practices: targets.map { |target| practice_summary(target) }
      }
    end

    def create
      input = strict_create_input
      result = Clinic::Implementation::ProvisionPractice.call(
        actor: current_user,
        name: input.fetch("name"),
        timezone: input.fetch("timezone"),
        idempotency_key: input.fetch("idempotency_key")
      )
      render json: detail_payload(result.target.reload), status: result.replayed ? :ok : :created
    end

    def show
      render json: detail_payload(@target)
    end

    def configuration
      render json: configuration_payload
    end

    def preview_configuration
      proposal = Clinic::Platform::PreviewConfiguration.call(
        practice: target_practice,
        actor: current_user,
        authority: Clinic::Implementation::Authority,
        profile_key: params.require(:profile_key),
        module_overrides: module_overrides,
        expected_configuration_version_id: requested_id!(
          params.require(:expected_configuration_version_id), :expected_configuration_version_id
        )
      )
      render json: configuration_payload(configuration: proposal.current).merge(
        preview: Clinic::Platform::ConfigurationPayload.proposal(proposal)
      )
    end

    def update_configuration
      configuration = Clinic::Platform::ChangeConfiguration.call(
        practice: target_practice,
        actor: current_user,
        authority: Clinic::Implementation::Authority,
        profile_key: params.require(:profile_key),
        module_overrides: module_overrides,
        expected_configuration_version_id: requested_id!(
          params.require(:expected_configuration_version_id), :expected_configuration_version_id
        ),
        reason: params.require(:reason)
      )
      render json: configuration_payload(configuration: configuration)
    end

    def finalize_configuration
      configuration = Clinic::Platform::FinalizeConfiguration.call(
        practice: target_practice,
        actor: current_user,
        authority: Clinic::Implementation::Authority,
        expected_configuration_version_id: requested_id!(
          params.require(:expected_configuration_version_id), :expected_configuration_version_id
        ),
        reason: params.require(:reason)
      )
      render json: configuration_payload(configuration: configuration)
    end

    private

    def require_implementation_authority
      Clinic::Implementation::Authority.authorize!(actor: current_user)
    end

    def load_target
      @target = Clinic::ImplementationTarget.includes(practice: :active_configuration_version)
        .find_by!(practice_id: requested_id!(params[:id], :id))
    end

    def target_practice
      @target.practice
    end

    def strict_create_input
      input = request.request_parameters.stringify_keys
      allowed = %w[name timezone idempotency_key]
      unexpected = input.keys - allowed
      raise ArgumentError, "Unexpected clinic provisioning fields: #{unexpected.sort.join(', ')}." if unexpected.any?
      missing = allowed.reject { |key| input.key?(key) }
      raise ArgumentError, "Missing clinic provisioning fields: #{missing.join(', ')}." if missing.any?

      allowed.index_with { |key| input.fetch(key) }
    end

    def module_overrides
      value = params[:module_overrides]
      return {} if value.nil?
      unless value.is_a?(ActionController::Parameters) || value.is_a?(Hash)
        raise ArgumentError, "Module overrides must be an object."
      end

      value.respond_to?(:to_unsafe_h) ? value.to_unsafe_h : value.to_h
    end

    def requested_id!(value, field)
      integer_id!(value, field: field)
    end

    def configuration_payload(target: @target, configuration: nil)
      practice = target.practice
      configuration ||= practice.active_configuration_version
      Clinic::Platform::ConfigurationPayload.call(
        practice: practice,
        configuration: configuration,
        can_manage_setup: configuration&.draft? &&
          Clinic::Implementation::Authority.can_manage?(practice: practice, actor: current_user)
      )
    end

    def practice_summary(target)
      practice = target.practice
      configuration = practice.active_configuration_version
      {
        id: practice.id,
        name: practice.name,
        timezone: practice.timezone,
        configuration: configuration && {
          id: configuration.id,
          version_number: configuration.version_number,
          lifecycle_state: configuration.lifecycle_state,
          profile_key: configuration.profile_key
        },
        go_live_status: target.go_live_status,
        updated_at: [ target.updated_at, practice.updated_at, configuration&.updated_at ].compact.max.iso8601(6)
      }
    end

    def detail_payload(target)
      practice = target.practice
      {
        schema_version: "meta-clinic-implementation-v1",
        can_access_implementation: true,
        practice: {
          id: practice.id,
          name: practice.name,
          timezone: practice.timezone,
          created_at: practice.created_at.iso8601(6),
          updated_at: practice.updated_at.iso8601(6)
        },
        configuration: configuration_payload(target: target),
        go_live_status: target.go_live_status
      }
    end
  end
end
