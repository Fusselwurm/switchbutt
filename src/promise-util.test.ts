import {test} from "node:test";
import {splitAsync} from "./promise-util";
import {strictEqual} from "node:assert";

test(splitAsync.name, (ctx, done) => {
    let runCount = 0;
    let resolveCount = 0;

    const [a, b] = splitAsync(() => {
        runCount++
        return Promise.resolve()
    })
    a().then(() => {
        resolveCount++
    });
    b().then(() => {
        resolveCount++
    });

    setTimeout(() => {
        strictEqual(runCount, 1)
        strictEqual(resolveCount, 2)
        done()
    })
});
