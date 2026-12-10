// Demo hashing only.
export const hash = (pw) => `h:${[...pw].reverse().join('')}`;
export const verify = (pw, h) => hash(pw) === h;
