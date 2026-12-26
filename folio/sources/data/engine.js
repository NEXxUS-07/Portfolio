/**
 * How the cars are driven. "torque" is World/Drivetrain.js: fuel, crank, converter and shafts. "classic" is the one before: the foot asks for a
 * speed and the engine pushes until it is there. To go back for everybody change MODEL, for one visit open the page with #engine=classic
 */
export const MODEL = 'torque'
export const getModel = (hash = globalThis.location?.hash ?? '') => /engine=(classic|torque)/.exec(hash)?.[1] ?? MODEL
