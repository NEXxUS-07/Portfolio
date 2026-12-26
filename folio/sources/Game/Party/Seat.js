// Where somebody was when the connection, the page or the phone gave up: the room, and the place in an off-road map. Of this device only
const KEY = 'ride-seat', KEEP = 15 * 60 * 1000

export function getSeat()
{
    try
    {
        const seat = JSON.parse(localStorage.getItem(KEY))
        return seat && Date.now() - seat.date < KEEP && /^[1-9]\d{4}$/.test(seat.room) ? seat : null
    }
    catch(error) { return null }
}

export function keepSeat(seat)
{
    try { seat ? localStorage.setItem(KEY, JSON.stringify({ ...seat, date: Date.now() })) : localStorage.removeItem(KEY) } catch(error) {}
}
