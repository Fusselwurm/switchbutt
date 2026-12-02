import {existsSync, readFileSync} from "fs";

type Mode = 'scraper' | 'webhook'

export interface ScraperConfig {
    secret: string
    token: string
    mode: 'scraper'
}

export interface WebhookConfig {
    mode: 'webhook'
}

export type Config = ScraperConfig|WebhookConfig

function isMode(value: unknown): value is Mode {
    return value === 'scraper' || value === 'webhook'
}

function getConfigFromEnv(): Config {
    const configuredMode = process.env.SWITCHBUTT_MODE ?? 'webhook'
    if (!isMode(configuredMode)) {
        throw new Error(`Invalid SWITCHBUTT_MODE: ${configuredMode}`)
    }
    if (configuredMode === 'webhook') return {mode: 'webhook'}

    const {SWITCHBUTT_SECRET: secret, SWITCHBUTT_TOKEN: token} = process.env
    if (!secret || !token) {
        throw new Error('SWITCHBUTT_SECRET and SWITCHBUTT_TOKEN are required in scraper mode')
    }
    return {mode: 'scraper', secret, token}
}

function parseConfig(contents: string): Config {
    const parsed: unknown = JSON.parse(contents)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Configuration must be a JSON object')
    }

    const config = parsed as Record<string, unknown>
    const hasMode = Object.prototype.hasOwnProperty.call(config, 'mode')
    const mode = hasMode ? config.mode : config.token && config.secret ? 'scraper' : undefined
    if (!isMode(mode)) {
        throw new Error('Configuration mode must be "webhook" or "scraper"')
    }
    if (mode === 'webhook') return {mode}
    if (typeof config.token !== 'string' || !config.token ||
        typeof config.secret !== 'string' || !config.secret) {
        throw new Error('Scraper mode requires non-empty token and secret values')
    }
    return {mode, token: config.token, secret: config.secret}
}

export function getConfig(): Config {
    const configPath = './config.json';
    if (!existsSync(configPath)) {
        return getConfigFromEnv();
    }
    const contents = readFileSync(configPath, { encoding: 'utf8', flag: 'r' })
    return parseConfig(contents)
}
