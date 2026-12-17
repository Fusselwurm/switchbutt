import {createHmac} from "crypto";
import {RequestOptions} from "node:http";
import {OutgoingHttpHeaders} from "http";
import {request} from "https";

export interface Device {
    deviceId: string
    deviceName: string
    deviceType: string
    enableCloudService: boolean
    hubDeviceId: string
}

export interface GetDevicesResponse {
    statusCode: number
    body: {
        deviceList: Device[]
        infraredRemoteList: unknown[]
    }
    message: string
}

export interface GetDeviceResponse<DEVICE_STATUS> {
    statusCode: number
    body: DEVICE_STATUS
    message: string
}

export interface SwitchBotApiResponse {
    statusCode: number
    body: unknown
    message: string
}


export interface SwitchBotEndpoint {
    port: number;
    host: string;
}

export interface SwitchbotSecrets {
    token: string;
    secret: string;
}

type Percentage = number // actually, an int[0…100]

export interface DeviceMeta {
    deviceId: string
    deviceName: string
    deviceType: string
    hubDeviceId: string
    enableCloudService: boolean
}

export interface DeviceStatus {
    version: string
    deviceId: string // MAC address
    deviceType: string
    hubDeviceId: string // MAC address
}

export interface WoIOSensor extends DeviceStatus {
    temperature: number
    battery?: Percentage // percentage
    lightLevel?: number
    humidity: Percentage
    deviceType: 'WoIOSensor'
}

export const defaultSwitchbotEndpoint: SwitchBotEndpoint = {
    host: 'api.switch-bot.com',
    port: 443,
}

export class SwitchbotApi {
    constructor(
        private readonly secrets: SwitchbotSecrets,
        private readonly endpoint: SwitchBotEndpoint  = defaultSwitchbotEndpoint,
        private readonly now?: Date,
    ) {
    }

    public async listDevices(): Promise<DeviceMeta[]> {
        const opts = this.buildRequestOptions('GET', '/v1.1/devices')
        const response = await this.doRequest<GetDevicesResponse>(opts);
        if (response.statusCode !== 100) {
            throw new Error(`SwitchBot API device list request failed: ${response.message}`)
        }
        return response.body.deviceList;
    }

    public async getDevice<DEVICE_TYPE>(deviceId: string): Promise<DEVICE_TYPE> {
        const opts = this.buildRequestOptions('GET', `/v1.1/devices/${deviceId}/status`)
        const response = await this.doRequest<GetDeviceResponse<DEVICE_TYPE>>(opts);
        if (response.statusCode !== 100) {
            throw new Error(`SwitchBot API status request failed for ${deviceId}: ${response.message}`)
        }
        return response.body;
    }

    public async setupWebhook(url: string): Promise<SwitchBotApiResponse> {
        const webhookUrl = new URL(url)
        if (webhookUrl.protocol !== 'https:') {
            throw new Error('SwitchBot webhook URL must use HTTPS')
        }

        const body = JSON.stringify({
            action: 'setupWebhook',
            url: webhookUrl.toString(),
            deviceList: 'ALL',
        })
        const options = this.buildRequestOptions('POST', '/v1.1/webhook/setupWebhook')
        options.headers = {
            ...options.headers,
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(body),
        }
        const response = await this.doRequest<SwitchBotApiResponse>(options, body)
        if (response.statusCode !== 100) {
            throw new Error(`SwitchBot webhook setup failed: ${response.message}`)
        }
        return response
    }

    private buildRequestOptions(method: string, path: string): RequestOptions {
        return {
            hostname: this.endpoint.host,
            port: this.endpoint.port,
            path: path,
            method: method,
            headers: buildRequestHeaders(this.secrets.token, this.secrets.secret, this.now || new Date()),
        }
    }

    private doRequest<T>(options: RequestOptions, body?: string): Promise<T> {
        return new Promise(
            function (resolve, reject) {
                let response = '';
                const req = request(options, res => {
                    res.on('data', d => {
                        response += d;
                    });
                    res.on('end', () => {
                        try {
                            if (res.statusCode === undefined || res.statusCode < 200 || res.statusCode >= 300) {
                                reject(new Error(`SwitchBot API returned HTTP ${res.statusCode ?? 'unknown'}`))
                                return
                            }
                            resolve(JSON.parse(response));
                        } catch (e) {
                            reject(e);
                        }
                    })
                });

                req.on('error', error => {
                    reject(error);
                });
                if (body !== undefined) req.write(body)
                req.end();
            }
        );

    }

}

export function buildRequestHeaders(token: string, secret: string, now: Date): OutgoingHttpHeaders {

    const t = now.getTime();
    const nonce = "requestID";
    const data = token + t + nonce;
    const signTerm = createHmac('sha256', secret)
        .update(Buffer.from(data, 'utf-8'))
        .digest();
    const sign = signTerm.toString("base64");

    return {
        Authorization: token,
        sign: sign,
        nonce: nonce,
        t: t,
    }
}
