CREATE TABLE model_prices (
  model VARCHAR(128) NOT NULL,
  provider VARCHAR(32) NOT NULL,
  input_price_per_million DECIMAL(12, 6) NOT NULL,
  output_price_per_million DECIMAL(12, 6) NOT NULL,
  PRIMARY KEY (model)
) ENGINE = InnoDB;

CREATE TABLE request_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  api_key_id BIGINT UNSIGNED NOT NULL,
  model VARCHAR(128) NOT NULL,
  prompt_tokens INT UNSIGNED NULL,
  completion_tokens INT UNSIGNED NULL,
  cost_usd DECIMAL(14, 8) NULL,
  latency_ms INT UNSIGNED NOT NULL,
  cache_status VARCHAR(16) NOT NULL,
  status_code SMALLINT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  KEY ix_request_logs_api_key_created (api_key_id, created_at),
  KEY ix_request_logs_created (created_at),
  CONSTRAINT fk_request_logs_api_key FOREIGN KEY (api_key_id) REFERENCES api_keys (id)
) ENGINE = InnoDB;

INSERT INTO model_prices (model, provider, input_price_per_million, output_price_per_million)
VALUES
  ('gpt-4o-mini', 'openai', 0.150000, 0.600000),
  ('gpt-4o', 'openai', 2.500000, 10.000000);
