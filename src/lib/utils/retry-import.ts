/**
 * 带重试的动态导入函数
 * 解决局域网访问时的 ChunkLoadError 问题
 */
export function retryImport<T>(
    importFn: () => Promise<T>,
    retries = 3,
    delay = 1000
): Promise<T> {
    return new Promise((resolve, reject) => {
        importFn()
            .then(resolve)
            .catch((error) => {
                if (retries > 0) {
                    setTimeout(() => {
                        retryImport(importFn, retries - 1, delay)
                            .then(resolve)
                            .catch(reject)
                    }, delay)
                } else {
                    reject(error)
                }
            })
    })
}
