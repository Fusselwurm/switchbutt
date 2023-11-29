import {Gauge} from "prom-client";
import {SwitchbotApi, WoIOSensor} from "./switchbot-api";
import {getConfig} from "../config";
import {splitAsync} from "./promise-util";

const cfg = getConfig();
const switchbot = new SwitchbotApi(cfg);

async function getResultsForAllWoIOSensors() {
    const devicelist = await switchbot.listDevices();
    const promises = devicelist.map(device => switchbot.getDevice<WoIOSensor>(device.deviceId));
    return (await Promise.allSettled(promises)).filter(r => r.status === 'fulfilled').map(r => r.value)
}

const [collector1, collector2] = splitAsync(getResultsForAllWoIOSensors);

export const woIOSensorGaugeHumidity = new Gauge({
    name: 'switchbot_woiosensor_humidity',
    aggregator: 'average',
    help: 'gauge that returns humidity as collected by WoIOSensors (temp/humidity sensors)',
    labelNames: ['id', 'name'],
    collect: async function() {
        const sensors  = await collector1();

        sensors.map(s =>
                this.labels({
                    id: s.deviceId,
                    name: s.deviceName
                }).set(s.humidity))
        }
})

export const woIOSensorGaugeTemperature = new Gauge({
    name: 'switchbot_woiosensor_temperature',
    aggregator: 'average',
    help: 'gauge that returns temperature as collected by WoIOSensors (temp/humidity sensors)',
    labelNames: ['id', 'name'],
    collect: async function() {
        const sensors  = await collector2();

        sensors.map(s =>
            this.labels({
                id: s.deviceId,
                name: s.deviceName
            }).set(s.humidity))
    }
})
