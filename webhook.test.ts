import {strictEqual} from "node:assert";
import {after, before, test} from "node:test";
import {AddressInfo} from "node:net";
import {Server} from "node:http";
import {newWebhook} from "./webhook";

let server: Server
let baseUrl: string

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
    strictEqual(await response.text(),
        [
            'switchbot_device_info{id="AA:BB:CC",name="Living room sensor",hub_device_id="11:22:33",device_type="WoIOSensor"} 1\n',
            'switchbot_device_online{id="AA:BB:CC",name="Living room sensor",hub_device_id="11:22:33",device_type="WoIOSensor"} 1\n',
            'switchbot_temperature{id="AA:BB:CC",name="Living room sensor",hub_device_id="11:22:33",device_type="WoIOSensor"} 19.5\n',
            'switchbot_humidity{id="AA:BB:CC",name="Living room sensor",hub_device_id="11:22:33",device_type="WoIOSensor"} 45\n',
            'switchbot_battery{id="AA:BB:CC",name="Living room sensor",hub_device_id="11:22:33",device_type="WoIOSensor"} 90\n',
            'switchbot_lightlevel{id="AA:BB:CC",name="Living room sensor",hub_device_id="11:22:33",device_type="WoIOSensor"} 2\n',
        ].join(''))
})

test('caches sensor webhook data and serves it as Prometheus metrics', async () => {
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
    strictEqual(metrics, [
        'switchbot_device_info{id="AA:BB:CC",name="Living room sensor",hub_device_id="11:22:33",device_type="WoIOSensor"} 1\n',
        'switchbot_device_online{id="AA:BB:CC",name="Living room sensor",hub_device_id="11:22:33",device_type="WoIOSensor"} 1\n',
        'switchbot_temperature{id="AA:BB:CC",name="Living room sensor",hub_device_id="11:22:33",device_type="WoIOSensor"} 21.5\n',
        'switchbot_humidity{id="AA:BB:CC",name="Living room sensor",hub_device_id="11:22:33",device_type="WoIOSensor"} 48\n',
        'switchbot_battery{id="AA:BB:CC",name="Living room sensor",hub_device_id="11:22:33",device_type="WoIOSensor"} 95\n',
        'switchbot_lightlevel{id="AA:BB:CC",name="Living room sensor",hub_device_id="11:22:33",device_type="WoIOSensor"} 3\n',
    ].join(''))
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
    strictEqual(metrics, [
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
            pollDeviceStatus: async () => ({temperature: 19.5, humidity: 45, battery: 0}),
            pollIntervalMs: 5,
        })
        server = pollServer
        await new Promise<void>(resolve => pollServer.listen(0, '127.0.0.1', resolve))
        const address = pollServer.address() as AddressInfo
        const pollBaseUrl = `http://127.0.0.1:${address.port}`

        let onlineMetric = ''
        for (let attempt = 0; attempt < 20; attempt++) {
            const response = await fetch(`${pollBaseUrl}/metrics`)
            onlineMetric = (await response.text()).split('\n').find(line =>
                line.startsWith('switchbot_device_online{')) ?? ''
            if (onlineMetric.endsWith(' 0')) break
            await new Promise(resolve => setTimeout(resolve, 5))
        }
        strictEqual(onlineMetric.endsWith(' 0'), true)
    } finally {
        if (server?.listening) {
            await new Promise<void>((resolve, reject) => {
                server.close(error => error ? reject(error) : resolve())
            })
        }
    }
})
