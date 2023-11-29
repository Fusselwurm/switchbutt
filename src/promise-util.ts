type PromiseCreator<T> = () => Promise<T>;

/**
 * pass one function that creates a promise
 * receive two functions that you can both call to get a promise - and the original promise is only called once
 *
 * @param fn
 */
export function splitAsync<T>(fn: PromiseCreator<T>): [PromiseCreator<T>, PromiseCreator<T>] {
    let p: Promise<T>
    const creator = function() {
        if (!p) {
            p = fn();
        }

        return p;
    }
    return [creator, creator]
}
