const icon = (paths) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`

export default [
    { name: 'engine', title: 'Engine', text: 'Faster start, more top speed', icon: icon('<path d="M4 10v7M4 13h3M7 9h7l3 3h3v6h-5l-2 2H7zM9 9V6M7 6h6"/>') },
    { name: 'tyres', title: 'Tyres', text: 'Sharper turns, shorter braking', icon: icon('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/>') },
    { name: 'nitro', title: 'Nitro', text: 'A much harder push', icon: icon('<path d="M12 3c1 4 5 6 5 11a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 1-3-1-6 1-10z"/>') },
    { name: 'suspension', title: 'Suspension', text: 'Higher jumps, softer landings', icon: icon('<path d="M12 2v3M8 5h8M8 8l8 2M8 12l8 2M8 16l8 2M8 21h8M8 5v3M16 10v2M8 12"/>') }
]
