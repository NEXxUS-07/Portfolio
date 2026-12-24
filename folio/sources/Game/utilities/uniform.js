import { uniform as uniformNode, renderGroup } from 'three/tsl'

// Values of the game are the same for every object of an image: they live in one shared block that is sent once,
// instead of being compared again for each object
export const uniform = (value, type) => uniformNode(value, type).setGroup(renderGroup)
