import {strictEqual} from "node:assert";
import {after, before, test} from "node:test";
import {AddressInfo} from "node:net";
import {Server} from "node:http";
import {newWebhook} from "./webhook";

let server: Server
let baseUrl: string

function withoutSampleTimestamps(metrics: string): string {
    return metrics.split('\n').map(line => line.replace(/ \d{13}$/, '')).join('\n')
}

function sampleTimestamps(metrics: string): number[] {
    return metrics.split('\n').filter(Boolean).map(line => {
        const match = line.match(/ (\d{13})$/)
        if (!match) throw new Error(`Missing sample timestamp: ${line}`)
        return Number(match[1])
    })
}

before(async () => {
    server = newWebhook([{
        deviceId: 'AA:BB:CC',
        deviceName: 'Living room sensor',
        deviceType: 'WoIOSensor',
        hubDeviceId: '11:22:33',
        enableCloudService: true,
    }], new Map([['AA:BB:CC', {
        temperature: 19.5,
        humidity: 45,
        battery: 90,
        lightLevel: 2,
    }]]))
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const address = server.address() as AddressInfo
    baseUrl = `http://127.0.0.1:${address.port}`
})

after(async () => {
    await new Promise<void>((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve())
    })
})

test('exposes prefetched device metadata before any webhook event', async () => {
    const response = await fetch(`${baseUrl}/metrics`)
    strictEqual(response.status, 200)
    const metrics = await response.text()
    strictEqual(withoutSampleTimestamps(metrics),
        [
            'switchbot_device_info{id="AA:BB:CC",name="Living room sensor",hub_device_id="11:22:33",device_type="WoIOSensor"} 1\n',
            'switchbot_device_online{id="AA:BB:CC",name="Living room sensor",hub_device_id="11:22:33",device_type="WoIOSensor"} 1\n',
            'switchbot_temperature{id="AA:BB:CC",name="Living room sensor",hub_device_id="11:22:33",device_type="WoIOSensor"} 19.5\n',
            'switchbot_humidity{id="AA:BB:CC",name="Living room sensor",hub_device_id="11:22:33",device_type="WoIOSensor"} 45\n',
            'switchbot_battery{id="AA:BB:CC",name="Living room sensor",hub_device_id="11:22:33",device_type="WoIOSensor"} 90\n',
            'switchbot_lightlevel{id="AA:BB:CC",name="Living room sensor",hub_device_id="11:22:33",device_type="WoIOSensor"} 2\n',
        ].join(''))
    const timestamps = sampleTimestamps(metrics)
    strictEqual(timestamps.length, metrics.trimEnd().split('\n').length)
    strictEqual(new Set(timestamps).size, 1)
})

test('caches sensor webhook data and serves it as Prometheus metrics', async () => {
    const beforeResponse = await fetch(`${baseUrl}/metrics`)
    const previousTimestamp = Math.max(...sampleTimestamps(await beforeResponse.text()))
    await new Promise(resolve => setTimeout(resolve, 5))

    const response = await fetch(`${baseUrl}/webhook`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
            eventType: 'changeReport',
            eventVersion: '1',
            context: {
                deviceType: 'WoIOSensor',
                deviceMac: 'AA:BB:CC',
                temperature: 21.5,
                humidity: 48,
                battery: 95,
                lightLevel: 3,
            },
        }),
    })
    strictEqual(response.status, 200)

    const metricsResponse = await fetch(`${baseUrl}/metrics`)
    strictEqual(metricsResponse.status, 200)
    const metrics = await metricsResponse.text()
    strictEqual(withoutSampleTimestamps(metrics), [
        'switchbot_device_info{id="AA:BB:CC",name="Living room sensor",hub_device_id="11:22:33",device_type="WoIOSensor"} 1\n',
        'switchbot_device_online{id="AA:BB:CC",name="Living room sensor",hub_device_id="11:22:33",device_type="WoIOSensor"} 1\n',
        'switchbot_temperature{id="AA:BB:CC",name="Living room sensor",hub_device_id="11:22:33",device_type="WoIOSensor"} 21.5\n',
        'switchbot_humidity{id="AA:BB:CC",name="Living room sensor",hub_device_id="11:22:33",device_type="WoIOSensor"} 48\n',
        'switchbot_battery{id="AA:BB:CC",name="Living room sensor",hub_device_id="11:22:33",device_type="WoIOSensor"} 95\n',
        'switchbot_lightlevel{id="AA:BB:CC",name="Living room sensor",hub_device_id="11:22:33",device_type="WoIOSensor"} 3\n',
    ].join(''))
    strictEqual(Math.max(...sampleTimestamps(metrics)) > previousTimestamp, true)
})

test('merges later events without losing prior metadata or metric values', async () => {
    const response = await fetch(`${baseUrl}/webhook`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
            eventType: 'changeReport',
            context: {deviceMac: 'AA:BB:CC', humidity: 51},
        }),
    })
    strictEqual(response.status, 200)

    const metricsResponse = await fetch(`${baseUrl}/metrics`)
    const metrics = await metricsResponse.text()
    strictEqual(withoutSampleTimestamps(metrics), [
        'switchbot_device_info{id="AA:BB:CC",name="Living room sensor",hub_device_id="11:22:33",device_type="WoIOSensor"} 1\n',
        'switchbot_device_online{id="AA:BB:CC",name="Living room sensor",hub_device_id="11:22:33",device_type="WoIOSensor"} 1\n',
        'switchbot_temperature{id="AA:BB:CC",name="Living room sensor",hub_device_id="11:22:33",device_type="WoIOSensor"} 21.5\n',
        'switchbot_humidity{id="AA:BB:CC",name="Living room sensor",hub_device_id="11:22:33",device_type="WoIOSensor"} 51\n',
        'switchbot_battery{id="AA:BB:CC",name="Living room sensor",hub_device_id="11:22:33",device_type="WoIOSensor"} 95\n',
        'switchbot_lightlevel{id="AA:BB:CC",name="Living room sensor",hub_device_id="11:22:33",device_type="WoIOSensor"} 3\n',
    ].join(''))
})

test('rejects malformed webhook payloads', async () => {
    const response = await fetch(`${baseUrl}/webhook`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: '{"eventType":',
    })
    strictEqual(response.status, 400)
})

test('periodically polls sensor status and marks zero readings offline', async () => {
    let server: Server | undefined
    try {
        const pollServer = newWebhook([{
            deviceId: 'AA:BB:CC',
            deviceName: 'Living room sensor',
            deviceType: 'WoIOSensor',
            hubDeviceId: '11:22:33',
            enableCloudService: true,
        }], new Map([['AA:BB:CC', {
            temperature: 19.5,
            humidity: 45,
            battery: 90,
        }]]), {
            pollDeviceStatus: async () => ({temperature: 0, humidity: 0, battery: 0}),
            pollIntervalMs: 5,
        })
        server = pollServer
        await new Promise<void>(resolve => pollServer.listen(0, '127.0.0.1', resolve))
        const address = pollServer.address() as AddressInfo
        const pollBaseUrl = `http://127.0.0.1:${address.port}`

        let onlineMetric = ''
        let polledMetrics = ''
        for (let attempt = 0; attempt < 20; attempt++) {
            const response = await fetch(`${pollBaseUrl}/metrics`)
            const metrics = await response.text()
            polledMetrics = metrics
            onlineMetric = metrics.split('\n').find(line =>
                line.startsWith('switchbot_device_online{')) ?? ''
            if (onlineMetric.includes('} 0 ')) break
            await new Promise(resolve => setTimeout(resolve, 5))
        }
        strictEqual(onlineMetric.includes('} 0 '), true)
        strictEqual(sampleTimestamps(polledMetrics).length, polledMetrics.trimEnd().split('\n').length)
    } finally {
        if (server?.listening) {
            await new Promise<void>((resolve, reject) => {
                server.close(error => error ? reject(error) : resolve())
            })
        }
    }
})
