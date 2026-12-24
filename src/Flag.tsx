import type { ReactNode } from 'react';

const star = (x: number, y: number, size: number, turn = 0) => {
    const points = Array.from({ length: 10 }, (_, index) => {
        const angle = (index * 36 - 90 + turn) * (Math.PI / 180);
        const far = index % 2 ? size * 0.382 : size;
        return `${(x + far * Math.cos(angle)).toFixed(2)},${(y + far * Math.sin(angle)).toFixed(2)}`;
    });
    return <polygon points={points.join(' ')} fill='#ffde00' />;
};
const leaf = (angle: number) => <ellipse key={angle} cx='18' cy='4.1' rx='1' ry='1.9' transform={`rotate(${angle} 18 12) rotate(${angle > 0 ? 32 : -32} 18 4.1)`} fill='#fff' />;

/** Drawn on 36 by 24, each by its own country's rules, small signs simplified. */
const FLAGS: Record<string, ReactNode> = {
    // The Arab League: a white crescent in a golden ring of links, inside a wreath, on green.
    ar: (
        <>
            <path d='M0 0h36v24H0z' fill='#007a3d' />
            {[-160, -136, -112, -88, -64, -40, 40, 64, 88, 112, 136, 160].map(leaf)}
            <circle cx='18' cy='12' r='5.1' fill='none' stroke='#fcd116' strokeWidth='1' strokeDasharray='1.5 .5' />
            <path d='M14.6 11.2a3.5 3.5 0 1 0 6.8 0 3.9 3.2 0 0 1-6.8 0z' fill='#fff' />
        </>
    ),
    en: (
        <>
            <path d='M0 0h36v24H0z' fill='#012169' />
            <path d='M0 0l36 24M36 0L0 24' stroke='#fff' strokeWidth='4.8' />
            <path d='M0 0l18 12M36 24L18 12' stroke='#c8102e' strokeWidth='1.6' transform='translate(-.45 .7)' />
            <path d='M36 0L18 12M0 24l18-12' stroke='#c8102e' strokeWidth='1.6' transform='translate(-.45 -.7)' />
            <path d='M18 0v24M0 12h36' stroke='#fff' strokeWidth='8' />
            <path d='M18 0v24M0 12h36' stroke='#c8102e' strokeWidth='4.8' />
        </>
    ),
    de: (
        <>
            <path d='M0 0h36v8H0z' fill='#000' />
            <path d='M0 8h36v8H0z' fill='#d00' />
            <path d='M0 16h36v8H0z' fill='#ffce00' />
        </>
    ),
    fr: (
        <>
            <path d='M0 0h12v24H0z' fill='#000091' />
            <path d='M12 0h12v24H12z' fill='#fff' />
            <path d='M24 0h12v24H24z' fill='#e1000f' />
        </>
    ),
    // The civil flag, without the coat of arms.
    es: (
        <>
            <path d='M0 0h36v24H0z' fill='#aa151b' />
            <path d='M0 6h36v12H0z' fill='#f1bf00' />
        </>
    ),
    ru: (
        <>
            <path d='M0 0h36v8H0z' fill='#fff' />
            <path d='M0 8h36v8H0z' fill='#0039a6' />
            <path d='M0 16h36v8H0z' fill='#d52b1e' />
        </>
    ),
    zh: (
        <>
            <path d='M0 0h36v24H0z' fill='#ee1c25' />
            {star(6, 6, 3.6)}
            {star(12, 2.4, 1.2, -23)}
            {star(14.4, 4.8, 1.2, -46)}
            {star(14.4, 8.4, 1.2, 0)}
            {star(12, 10.8, 1.2, 21)}
        </>
    ),
};

/** A language somebody added has no flag of ours; its letters stand there instead. */
export default function Flag({ code }: { code: string }) {
    return FLAGS[code] ? (
        <svg className='langs-flag' viewBox='0 0 36 24' aria-hidden='true'>
            {FLAGS[code]}
        </svg>
    ) : (
        <span className='langs-letters' aria-hidden='true'>
            {code}
        </span>
    );
}
