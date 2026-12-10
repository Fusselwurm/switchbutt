import {getConfig} from "./config";
import {SwitchbotApi} from "./src/switchbot-api";

async function main(): Promise<void> {
    const url = process.argv[2]
    if (!url) {
        throw new Error('Usage: npm run setup-webhook -- https://your-domain.example/webhook')
    }

    const config = getConfig()
    let {token, secret} = config
    if (process.env.SWITCHBUTT_TOKEN || process.env.SWITCHBUTT_SECRET) {
        if (!process.env.SWITCHBUTT_TOKEN || !process.env.SWITCHBUTT_SECRET) {
            throw new Error('SWITCHBUTT_TOKEN and SWITCHBUTT_SECRET must be configured together')
        }
        token = process.env.SWITCHBUTT_TOKEN
        secret = process.env.SWITCHBUTT_SECRET
    }
    if (!token || !secret) {
        throw new Error('Webhook setup requires SWITCHBUTT_TOKEN and SWITCHBUTT_SECRET')
    }

    const result = await new SwitchbotApi({token, secret}).setupWebhook(url)
    console.log(`SwitchBot webhook configured: ${result.message}`)
}

void main().catch(error => {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
})
