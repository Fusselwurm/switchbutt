import * as fs from "fs";

type Mode = 'scraper' | 'webhook'

interface BaseConfig {
    mode: Mode
    port?: number
}

export interface ScraperConfig extends BaseConfig {
    secret: string
    token: string
    mode: 'scraper'
}

export interface WebhookConfig extends BaseConfig {
    mode: 'webhook'
    secret?: string
    token?: string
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
    const {SWITCHBUTT_SECRET: secret, SWITCHBUTT_TOKEN: token, SWITCHBUTT_PORT: portStr} = process.env
    const port = parseInt(portStr || '', 10) || 80
    if (Boolean(secret) !== Boolean(token)) {
        throw new Error('SWITCHBUTT_SECRET and SWITCHBUTT_TOKEN must be configured together')
    }
    if (configuredMode === 'webhook') {
        return {mode: 'webhook', port, ...(secret && token ? {secret, token} : {})}
    }
    if (!secret || !token) {
        throw new Error('SWITCHBUTT_SECRET and SWITCHBUTT_TOKEN are required in scraper mode')
    }
    return {mode: 'scraper', port, secret, token}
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
    const port = config.port ? parseInt(String(config.port), 10) : 80;
    if (mode === 'webhook') {
        const {secret, token} = config
        if (secret === undefined && token === undefined) return {mode}
        if (typeof secret !== 'string' || !secret || typeof token !== 'string' || !token) {
            throw new Error('Webhook mode requires both token and secret, or neither')
        }
        return {mode, secret, token, port}
    }
    if (typeof config.token !== 'string' || !config.token ||
        typeof config.secret !== 'string' || !config.secret) {
        throw new Error('Scraper mode requires non-empty token and secret values')
    }
    return {mode, token: config.token, secret: config.secret, port}
}

export function getConfig(): Config {
    const configPath = './config.json';
    if (!fs.existsSync(configPath)) {
        return getConfigFromEnv();
    }
    const contents = fs.readFileSync(configPath, { encoding: 'utf8', flag: 'r' })
    return parseConfig(contents)
}
