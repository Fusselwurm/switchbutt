import {IncomingMessage, Server} from "node:http";
import {Buffer} from "node:buffer";
import {DeviceMeta} from "./src/switchbot-api";

type SensorMetric = 'temperature' | 'humidity' | 'battery' | 'lightLevel'
type SensorMetrics = Partial<Record<SensorMetric, number>>

interface SensorSnapshot {
    deviceType: string
    deviceName?: string
    hubDeviceId?: string
    metrics: SensorMetrics
}

interface WebhookEvent {
    eventType: string
    context: Record<string, unknown>
}

const metricNames: Record<SensorMetric, string> = {
    temperature: 'switchbot_temperature',
    humidity: 'switchbot_humidity',
    battery: 'switchbot_battery',
    lightLevel: 'switchbot_lightlevel',
}

class PayloadTooLargeError extends Error {}
class InvalidPayloadError extends Error {}

async function readEvent(req: IncomingMessage): Promise<WebhookEvent> {
    const chunks: Buffer[] = []
    let length = 0
    let tooLarge = false
    for await (const chunk of req) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
        length += buffer.length
        if (length > 1024 * 1024) {
            tooLarge = true
        } else {
            chunks.push(buffer)
        }
    }
    if (tooLarge) throw new PayloadTooLargeError()

    let payload: unknown
    try {
        payload = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    } catch {
        throw new InvalidPayloadError('Webhook body must be valid JSON')
    }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        throw new InvalidPayloadError('Webhook payload must be a JSON object')
    }
    console.info('Received SwitchBot webhook event', payload)
    const event = payload as Record<string, unknown>
    if (typeof event.eventType !== 'string' || !event.context ||
        typeof event.context !== 'object' || Array.isArray(event.context)) {
        throw new InvalidPayloadError('Webhook payload must contain eventType and context')
    }
    return {eventType: event.eventType, context: event.context as Record<string, unknown>}
}

function storeSensorEvent(event: WebhookEvent, snapshots: Map<string, SensorSnapshot>): void {
    const {deviceMac, deviceType, deviceName, hubDeviceId, ...values} = event.context
    if (typeof deviceMac !== 'string' || !deviceMac) return

    const existing = snapshots.get(deviceMac)
    const updatedDeviceType = typeof deviceType === 'string' && deviceType
        ? deviceType
        : existing?.deviceType
    if (!updatedDeviceType) return

    const metrics = sensorMetrics(values)
    snapshots.set(deviceMac, {
        ...existing,
        deviceType: updatedDeviceType,
        ...(typeof deviceName === 'string' ? {deviceName} : {}),
        ...(typeof hubDeviceId === 'string' ? {hubDeviceId} : {}),
        metrics: {...existing?.metrics, ...metrics},
    })
}

function sensorMetrics(values: Record<string, unknown>): SensorMetrics {
    const metrics: SensorMetrics = {}
    for (const key of Object.keys(metricNames) as SensorMetric[]) {
        const value = values[key]
        if (typeof value === 'number' && Number.isFinite(value)) {
            metrics[key] = value
        }
    }
    return metrics
}

function escapeLabel(value: string): string {
    return value.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/"/g, '\\"')
}

function renderMetrics(snapshots: Map<string, SensorSnapshot>): string {
    let output = ''
    snapshots.forEach((snapshot, deviceId) => {
        const labels = [
            `id="${escapeLabel(deviceId)}"`,
            `name="${escapeLabel(snapshot.deviceName ?? '')}"`,
            `hub_device_id="${escapeLabel(snapshot.hubDeviceId ?? '')}"`,
            `device_type="${escapeLabel(snapshot.deviceType)}"`,
        ].join(',')
        output += `switchbot_device_info{${labels}} 1\n`
        for (const [key, name] of Object.entries(metricNames) as [SensorMetric, string][]) {
            const value = snapshot.metrics[key]
            if (value !== undefined) output += `${name}{${labels}} ${value}\n`
        }
    })
    return output
}

export function newWebhook(
    devices: DeviceMeta[] = [],
    initialStatuses: Map<string, Record<string, unknown>> = new Map(),
): Server {
    const snapshots = new Map<string, SensorSnapshot>(
        devices.map(device => [device.deviceId, {
            deviceType: device.deviceType,
            deviceName: device.deviceName,
            hubDeviceId: device.hubDeviceId,
            metrics: sensorMetrics(initialStatuses.get(device.deviceId) ?? {}),
        }]),
    )
    return new Server((req, res) => {
        const path = req.url?.split('?')[0]
        if (path === '/webhook' && req.method === 'POST') {
            void readEvent(req).then(event => {
                if (event.eventType === 'changeReport') storeSensorEvent(event, snapshots)
                res.statusCode = 200
                res.end()
            }).catch(error => {
                if (error instanceof PayloadTooLargeError) {
                    res.statusCode = 413
                } else if (error instanceof InvalidPayloadError) {
                    res.statusCode = 400
                } else {
                    console.error('Failed to process SwitchBot webhook', error)
                    res.statusCode = 500
                }
                res.end()
            })
            return
        }
        if (path === '/metrics' && req.method === 'GET') {
            res.statusCode = 200
            res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8')
            res.end(renderMetrics(snapshots))
            return
        }
        res.statusCode = path === '/webhook' || path === '/metrics' ? 405 : 404
        res.end()
    })
}
