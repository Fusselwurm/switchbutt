import {Config} from "./config";
import {DeviceMeta, SwitchbotApi, WoIOSensor} from "./src/switchbot-api";
import {Server} from "node:http";

function fmtMetric(metric: string, attributes: Record<string, string>, value: string, timestamp?: number) {
    const attrs = Object.entries(attributes).map(([k, v], i) => {
        return `${k}="${v}"`
    }).join(' ')

    return `${metric}{${attrs}} ${value}${timestamp ? ' ' + timestamp : ''}\n`
}

function metricProperties(d: DeviceMeta): Record<string, string> {
    return {id: d.deviceId, name: d.deviceName, hub_device_id: d.hubDeviceId}
}

export function newScraper(config: Config): Server {
    if (config.mode !== 'scraper') {
        throw new Error('The scraper requires scraper mode configuration')
    }
    return new Server((req, res) => {
        if  (req.url !== '/metrics') {
            res.statusCode = 404;
            return res.end();
        }

        const switchbot = new SwitchbotApi(config)
        switchbot.listDevices().then((devicelist) => {
            console.debug(devicelist)
            const promises = devicelist.map(deviceMeta =>
                switchbot.getDevice<WoIOSensor>(deviceMeta.deviceId).then(dS => ({dS, deviceMeta, timestamp: Date.now()})),
            )
            Promise.allSettled(promises).then(results => {
                res.setHeader('Content-Type', 'text/plain;charset=utf-8')
                results.forEach(singleResult => {
                    console.debug(singleResult)
                    if (singleResult.status === 'fulfilled') {
                        const s = singleResult.value;
                        try {
                            const properties = metricProperties(s.deviceMeta)
                            res.write(fmtMetric('switchbot_humidity', properties, s.dS.humidity.toString(), s.timestamp))
                            res.write(fmtMetric('switchbot_temperature', properties, s.dS.temperature.toString(), s.timestamp))
                            if (s.dS.battery) {
                                res.write(fmtMetric('switchbot_battery', properties, s.dS.battery.toString(), s.timestamp))
                            }
                            if (s.dS.lightLevel) {
                                res.write(fmtMetric('switchbot_lightlevel', properties, s.dS.lightLevel.toString(), s.timestamp))
                            }
                        } catch (e) {
                            console.error(s, e)
                        }
                    }
                })

                res.statusCode = 200
                res.end()
            });
        });
    });

}
