/**
 * The choices of graphics. "tier": Low or High of Quality.js, null follows the device. "most": the highest sharpness, in parts of the
 * screen. "least" and "cap": between which steps of Load.js the details may go. Whatever is chosen, the ride stays smooth first:
 * sharpness still gives way when the device can't follow
 */
export const GRAPHICS = {
    auto: { name: 'Automatic', text: 'Follows your device', tier: null, most: null, least: 0, cap: 4 },
    ultralow: { name: 'Ultra low', text: 'For very slow devices', tier: 0, most: 0.5, least: 4, cap: 4 },
    low: { name: 'Low', text: 'Cool and light on the battery', tier: 0, most: 0.6, least: 2, cap: 4 },
    balanced: { name: 'Balanced', text: 'Smooth, with most details', tier: 0, most: null, least: 0, cap: 4 },
    high: { name: 'High', text: 'Sharper, with fine shadows', tier: 1, most: 1, least: 0, cap: 4 },
    ultra: { name: 'Ultra', text: 'All details. Needs a strong device', tier: 1, most: 1, least: 0, cap: 1 },
    custom: { name: 'Custom', text: 'Your own sharpness and details', tier: null, most: null, least: 0, cap: 4 }
}
export const SHARPNESS = [ 0.5, 0.66, 0.8, 1 ]
export const DETAILS = [ [ 'All', 0 ], [ 'Most', 1 ], [ 'Some', 2 ], [ 'Few', 4 ] ]

// What a choice means, with the own values of "custom": { sharp, detail } as places in the two lists above
export const getGraphics = (name, custom = {}) =>
{
    const item = GRAPHICS[name] ?? GRAPHICS.auto
    if(item !== GRAPHICS.custom)
        return item
    const most = SHARPNESS[custom.sharp] ?? 0.66, [ , least ] = DETAILS[custom.detail] ?? DETAILS[0]
    return { ...item, tier: most > 0.7 ? 1 : 0, most, least }
}
