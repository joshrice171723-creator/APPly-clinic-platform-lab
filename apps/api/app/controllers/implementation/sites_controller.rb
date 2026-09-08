module Implementation
  class SitesController < ApplicationController
    include Clinic::Api::RequestParameters
    wrap_parameters false

    before_action :require_member
    before_action :require_implementation_authority
    before_action :load_target
    before_action :require_finalized_configuration

    rescue_from Clinic::Authorization::Denied do |error|
      render json: { error: error.message }, status: :forbidden
    end
    rescue_from Clinic::Implementation::ExecuteSiteOperation::Conflict do |error|
      render json: { error: error.message, code: "idempotency_conflict" }, status: :conflict
    end
    rescue_from ActiveRecord::StaleObjectError do
      render json: { error: "This facility changed. Reload before trying again.", code: "stale_record" },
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
      sites = target_practice.sites.includes(:operating_hours, :hour_exceptions, :rooms)
        .order(:code, :id).limit(100)
      render json: envelope.merge(sites: sites.map { |site| site_payload(site) })
    end

    def create
      input = strict_input(%w[site idempotency_key])
      outcome = Clinic::Implementation::ExecuteSiteOperation.call(
        target: @target,
        actor: current_user,
        operation_code: "site.create",
        request_key: input.fetch("idempotency_key"),
        attributes: input.fetch("site")
      )
      render json: envelope.merge(site: outcome.committed_payload, replayed: outcome.replayed),
        status: outcome.replayed ? :ok : :created
    end

    def update
      input = strict_input(%w[site expected_updated_at idempotency_key])
      site = target_practice.sites.find(requested_id!(params[:id], :id))
      outcome = Clinic::Implementation::ExecuteSiteOperation.call(
        target: @target,
        actor: current_user,
        operation_code: "site.update",
        request_key: input.fetch("idempotency_key"),
        attributes: input.fetch("site"),
        site: site,
        expected_updated_at: input.fetch("expected_updated_at")
      )
      render json: envelope.merge(site: outcome.committed_payload, replayed: outcome.replayed)
    end

    private

    def require_implementation_authority
      Clinic::Implementation::Authority.authorize!(actor: current_user)
    end

    def load_target
      @target = Clinic::ImplementationTarget.includes(practice: :active_configuration_version)
        .find_by!(practice_id: requested_id!(params[:practice_id], :practice_id))
    end

    def require_finalized_configuration
      return if target_practice.active_configuration_version&.finalized?

      render json: {
        error: "Finalize clinic module setup before configuring locations.",
        code: "configuration_not_finalized"
      }, status: :unprocessable_entity
    end

    def target_practice
      @target.practice
    end

    def strict_input(allowed)
      input = request.request_parameters.stringify_keys
      unexpected = input.keys - allowed
      raise ArgumentError, "Unexpected facility fields: #{unexpected.sort.join(', ')}." if unexpected.any?
      missing = allowed.reject { |key| input.key?(key) }
      raise ArgumentError, "Missing facility fields: #{missing.join(', ')}." if missing.any?

      allowed.index_with { |key| input.fetch(key) }
    end

    def envelope
      practice = target_practice
      configuration = practice.active_configuration_version
      {
        schema_version: "meta-clinic-implementation-v1",
        can_access_implementation: true,
        practice: { id: practice.id, name: practice.name, timezone: practice.timezone },
        configuration: {
          id: configuration.id,
          version_number: configuration.version_number,
          lifecycle_state: configuration.lifecycle_state
        },
        go_live_status: @target.go_live_status
      }
    end

    def site_payload(site)
      Clinic::FacilitySerializer.site(site, detail: true).merge(updated_at: site.updated_at.utc.iso8601(6))
    end
  end
end
