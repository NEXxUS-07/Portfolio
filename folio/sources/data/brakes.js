/**
 * The foot brake, wheel by wheel. The pressure builds up in a tenth of a second and is gone at once, a wheel that stops turning before
 * the car does is let go for a moment, long braking downhill makes the discs hot and weak, and water on them weakens the first bite.
 * Plain arithmetic, so that it can be tested without a browser
 */
const RISE = 0.06                       // Seconds
const LET = 0.35                        // The least an anti-lock leaves of the pressure
const HEAT = 1 / 34, COOL = 26          // Of a wheel for the energy it takes in, and seconds until most of it is gone
const FADE = 0.38, WET = 0.2            // Of the force, at the most

export const press = (pedal, wish, time) => wish <= pedal ? wish : pedal + (wish - pedal) * (1 - Math.exp(- time / RISE))

// 1 while the wheel turns with the car
export const release = (ease, { spin, speed, pedal, time }) =>
{
    const isLocked = pedal > 0.05 && Math.abs(speed) > 1 && Math.abs(spin) < Math.abs(speed) * 0.45
    return Math.min(1, Math.max(LET, ease + (isLocked ? - 12 : 6) * time))
}

// "energy": what this brake took, for each unit of the mass of the car
export const warm = (hot, energy, time) => Math.min(3, (hot + energy * HEAT) * Math.exp(- time / COOL))

export const getForce = (hot = 0, damp = 0) => (1 - FADE * Math.min(1, Math.max(0, (hot - 1) / 1.4))) * (1 - WET * damp * Math.max(0, 1 - hot))
