# Local-only application boundary. Reconnection requires an explicit reviewed change.
require "net/http"

module MetaClinicIsolation
  class Disconnected < StandardError; end
  DATABASE_PORT = "54339"
  DATABASE_NAME = /\Ameta_clinic_[a-z0-9_]+\z/

  def self.validate!(environment = ENV)
    raise Disconnected, "Hosted execution is disconnected for meta_clinic" if environment["RAILS_ENV"] == "production"
    if environment.keys.any? { |key| key.end_with?("DATABASE_URL") && !environment[key].to_s.empty? }
      raise Disconnected, "Database URLs are disabled; use the isolated meta_clinic database"
    end
    { "PGHOST" => "127.0.0.1", "PGPORT" => DATABASE_PORT, "PGUSER" => "meta_clinic_owner" }.each do |key, value|
      raise Disconnected, "Non-meta_clinic database connection rejected" if environment[key] && environment[key] != value
    end
    %w[PGDATABASE META_CLINIC_DEVELOPMENT_DATABASE META_CLINIC_TEST_DATABASE].each do |key|
      raise Disconnected, "Database name is outside meta_clinic" if environment[key] && !DATABASE_NAME.match?(environment[key])
    end
  end

  module DisconnectedHttp
    def connect
      raise MetaClinicIsolation::Disconnected, "Outbound HTTP integrations are disconnected for meta_clinic"
    end
  end
end

MetaClinicIsolation.validate!
# Remove inherited provider/encryption credentials in this process only.
# This does not alter the user's host environment or another application's keys.
ENV.keys.grep(/\A(?:AWS_|STRIPE_|TWILIO_|OPENROUTER_|ACTIVE_RECORD_ENCRYPTION_|APP_CLINIC_IDEMPOTENCY_HMAC_)/).each { |key| ENV.delete(key) }
ENV.delete("SECRET_KEY_BASE")
ENV.delete("RAILS_MASTER_KEY")
Net::HTTP.prepend(MetaClinicIsolation::DisconnectedHttp)
