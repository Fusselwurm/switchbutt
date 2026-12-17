# SwitchBot webhook exporter

The daemon accepts SwitchBot webhook events and exposes device metadata and the latest reported sensor values as Prometheus metrics. It listens on port `8070`; webhook mode fetches the device inventory once at startup when API credentials are configured, but does not poll device status.

## Configuration

Create `config.json` with:

```json
{
  "mode": "webhook"
}
```

Or set `SWITCHBUTT_MODE=webhook`. The webhook receiver is `POST /webhook` and Prometheus scrapes `GET /metrics`. The receiver must be reachable by SwitchBot over HTTPS; terminate TLS in a reverse proxy if needed and forward requests to port `8070`.

Register the public receiver URL with SwitchBot using its API:

```json
{
  "action": "setupWebhook",
  "url": "https://your-domain.example/webhook",
  "deviceList": "ALL"
}
```

Send that body as an authenticated `POST` to `https://api.switch-bot.com/v1.1/webhook/setupWebhook`. See the [SwitchBot API webhook documentation](https://github.com/OpenWonderLabs/SwitchBotAPI#webhook) for request signing.

The project includes a command to register the webhook. Set `SWITCHBUTT_TOKEN` and `SWITCHBUTT_SECRET` (or add `token` and `secret` to `config.json`), build the project, then run:

```sh
npm run build
npm run setup-webhook -- https://your-domain.example/webhook
```

The command submits the HTTPS URL for all devices and reports SwitchBot API errors.

When `token` and `secret` are configured in webhook mode, startup fetches the device inventory from the SwitchBot API. The exporter exposes each known device immediately as `switchbot_device_info` and merges received change reports into the device metadata. It caches the latest temperature, humidity, battery, and light-level values in memory, emitting `switchbot_temperature`, `switchbot_humidity`, `switchbot_battery`, and `switchbot_lightlevel` with `id`, `name`, `hub_device_id`, and `device_type` labels once values arrive. Sensor values are lost when the process restarts. Without API credentials, webhook-only operation remains available, but device names and hub IDs are unavailable until included in events.

To keep using the legacy polling exporter, set `"mode": "scraper"` and provide `token` and `secret` in `config.json`, or set `SWITCHBUTT_MODE=scraper`, `SWITCHBUTT_TOKEN`, and `SWITCHBUTT_SECRET`.

## Docker image

Pushing a Git tag builds and publishes the corresponding image to `ghcr.io/fusselwurm/switchbutt` with the tag as its image tag.
