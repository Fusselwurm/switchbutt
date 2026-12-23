import {strictEqual} from "node:assert";
import {test} from "node:test";
import {formatMetric} from "./prometheus-metric";

test('formats Prometheus labels and sample timestamps consistently', () => {
    strictEqual(
        formatMetric('switchbot_temperature', {
            id: 'AA:BB:CC',
            name: 'Living "room"\nsecond floor',
        }, 19.5, 1234),
        'switchbot_temperature{id="AA:BB:CC",name="Living \\"room\\"\\nsecond floor"} 19.5 1234\n',
    )
})
