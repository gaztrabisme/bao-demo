// What kind of thing a picture or a number is. The same words and the same small sign everywhere (css/base.css).
import { h } from './data.js';
const WORDS = { photo: 'Ảnh thật', model: 'Số của mô hình', example: 'Ví dụ (giả định)', drawing: 'Hình minh họa' };
export const kind = (which, more = '') => h('span', { class: 'kind', 'data-kind': which }, WORDS[which] + more);
export const numbersOf = (ctx) => kind(ctx.example ? 'example' : 'model');
