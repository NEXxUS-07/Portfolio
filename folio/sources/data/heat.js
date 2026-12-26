/**
 * What a phone gives up the longer it is ridden, before it gets hot: it has no fan, and once its chips slow themselves down the images
 * stutter. "least": step of Load.js, "sharp": part of the sharpness, "isCalm": more than 60 images per second wait until it is cool
 */
const PLAN = [
    { from: 0, least: 0, sharp: 1, isCalm: false },
    { from: 150, least: 1, sharp: 1, isCalm: false },
    { from: 330, least: 2, sharp: 0.92, isCalm: false },
    { from: 600, least: 2, sharp: 0.85, isCalm: true }
]
const MOST = 780                    // Seconds: more warmth than that isn't counted
const COOL = 1.6                    // Resting cools faster than riding warms
const CHARGE = 1.5                  // The charger warms it too

// Seconds of riding that count, after "ridden" more or "rested" more of them
export const addHeat = (heat, { ridden = 0, rested = 0, isCharging = false }) => Math.max(0, Math.min(MOST, heat + ridden * (isCharging ? CHARGE : 1) - rested * COOL))

// A little less warmth is needed to stay in a step than to get there, or it would go back and forth
export const getHeatStep = (heat, before = 0) =>
{
    let step = 0
    for(let i = 1; i < PLAN.length; i++)
        if(heat >= PLAN[i].from - (i <= before ? 60 : 0))
            step = i
    return { step, ...PLAN[step] }
}
