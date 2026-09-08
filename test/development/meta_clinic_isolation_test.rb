require "minitest/autorun"
require_relative "../../apps/api/config/meta_clinic_isolation"

class MetaClinicIsolationTest < Minitest::Test
  def test_accepts_only_project_database_identity
    MetaClinicIsolation.validate!({})
    MetaClinicIsolation.validate!({"PGHOST" => "127.0.0.1", "PGPORT" => "54339", "PGUSER" => "meta_clinic_owner", "META_CLINIC_TEST_DATABASE" => "meta_clinic_test"})
  end

  def test_rejects_inherited_or_remote_database_settings
    [{"DATABASE_URL" => "postgres://synthetic.invalid/other"},
      {"PRIMARY_DATABASE_URL" => "postgres://synthetic.invalid/other"},
      {"PGHOST" => "synthetic.invalid"}, {"PGPORT" => "54329"},
      {"PGUSER" => "postgres"}, {"PGDATABASE" => "other_test"},
      {"META_CLINIC_DEVELOPMENT_DATABASE" => "other_development"},
      {"RAILS_ENV" => "production"}].each do |settings|
      assert_raises(MetaClinicIsolation::Disconnected) { MetaClinicIsolation.validate!(settings) }
    end
  end

  def test_http_fails_before_connecting_even_to_loopback
    ["https://synthetic.invalid", "http://127.0.0.1:3001"].each do |url|
      assert_raises(MetaClinicIsolation::Disconnected) { Net::HTTP.get(URI(url)) }
    end
  end
end
