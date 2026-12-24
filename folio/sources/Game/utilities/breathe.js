let last = 0

/**
 * Long work stops here once in a while, so the page can answer: draw, or turn with the phone
 */
export const breathe = async () =>
{
    if(performance.now() - last < 30)
        return
    await new Promise(resolve => setTimeout(resolve))
    last = performance.now()
}
