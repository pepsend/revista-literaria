// @ts-check

import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';

/**
 * Los textos pegados desde Word/Docs suelen traer:
 * 1) Una tabulación (o 4 espacios) al inicio de cada párrafo, que Markdown
 *    interpreta como "bloque de código" y muestra en cajas monoespaciadas feas.
 * 2) Líneas vacías con espacios duros (&nbsp; / \u00A0) o caracteres invisibles
 *    generados por Decap CMS al pegar dobles saltos de línea, que crean huecos
 *    enormes entre párrafos.
 *
 * Como esta es una revista literaria y no usamos código, convertimos cualquier
 * bloque de código indentado en párrafos normales y eliminamos los párrafos
 * vacíos con &nbsp; en textos en prosa (se preservan en Poesía para no juntar
 * estrofas). Así el cuerpo se ve siempre parejo, sin importar cómo se pegue.
 */
function remarkTidyProse() {
	const clean = (s) =>
		String(s)
			.replace(/[\u200B\u200C\u200D\uFEFF]/g, '')
			.replace(/[ \t\u00A0]+/g, ' ')
			.trim();

	const isBlankInline = (n) => {
		if (!n) return true;
		if (n.type === 'text') return /^[\s\u00A0\u200B\u200C\u200D\uFEFF]*$/.test(n.value);
		if (n.type === 'html') {
			return /^(?:&nbsp;|&#160;|&#x0*a0;|<br\s*\/?>|[\s\u00A0\u200B\u200C\u200D\uFEFF])*$/i.test(n.value);
		}
		if (n.type === 'break') return true;
		if (Array.isArray(n.children) && ['strong', 'emphasis', 'delete'].includes(n.type)) {
			return n.children.every(isBlankInline);
		}
		return false;
	};

	const isBlankParagraph = (node) =>
		node &&
		node.type === 'paragraph' &&
		Array.isArray(node.children) &&
		node.children.every(isBlankInline);

	// Reconstruye el formato inline (cursiva/negrita) del texto que quedó atrapado
	// como "código". Sin esto, un párrafo pegado con *cursiva* o **negrita** perdía
	// el énfasis al limpiarse (se veía el texto plano con los asteriscos).
	const parseInline = (text) => {
		const nodes = [];
		const re = /\*\*([^*]+)\*\*|__([^_]+)__|\*([^*]+)\*|_([^_]+)_/g;
		let last = 0;
		let m;
		while ((m = re.exec(text))) {
			if (m.index > last) nodes.push({ type: 'text', value: text.slice(last, m.index) });
			if (m[1] != null) nodes.push({ type: 'strong', children: [{ type: 'text', value: m[1] }] });
			else if (m[2] != null) nodes.push({ type: 'strong', children: [{ type: 'text', value: m[2] }] });
			else if (m[3] != null) nodes.push({ type: 'emphasis', children: [{ type: 'text', value: m[3] }] });
			else if (m[4] != null) nodes.push({ type: 'emphasis', children: [{ type: 'text', value: m[4] }] });
			last = re.lastIndex;
		}
		if (last < text.length) nodes.push({ type: 'text', value: text.slice(last) });
		return nodes.length ? nodes : [{ type: 'text', value: text }];
	};
	const toPara = (text) => ({ type: 'paragraph', children: parseInline(text) });
	const walk = (node, preserveBlankParas) => {
		if (!node || !Array.isArray(node.children)) return;
		for (let i = 0; i < node.children.length; i++) {
			const child = node.children[i];
			if (child && child.type === 'code') {
				const paras = clean(child.value)
					.split(/\n{2,}/)
					.map((p) => clean(p))
					.filter(Boolean)
					.map(toPara);
				if (paras.length) {
					node.children.splice(i, 1, ...paras);
					i += paras.length - 1;
				} else {
					node.children.splice(i, 1);
					i -= 1;
				}
			} else if (!preserveBlankParas && isBlankParagraph(child)) {
				node.children.splice(i, 1);
				i -= 1;
			} else {
				if (!preserveBlankParas && child && child.type === 'paragraph' && Array.isArray(child.children)) {
					const first = child.children[0];
					if (first && first.type === 'text') {
						first.value = first.value.replace(
							/^[\u00A0\u200B\u200C\u200D\uFEFF]+[\s\u00A0\u200B\u200C\u200D\uFEFF]*/,
							''
						);
					}
				}
				walk(child, preserveBlankParas);
			}
		}
	};
	return (tree, file) => {
		const cat = String(file?.data?.astro?.frontmatter?.category || '')
			.trim()
			.toLowerCase();
		const preserveBlankParas = cat === 'poesía' || cat === 'poesia';
		walk(tree, preserveBlankParas);
	};
}

// https://astro.build/config
export default defineConfig({
	markdown: {
		remarkPlugins: [remarkTidyProse],
	},
	site: 'https://abuliaterminal.cl',
	integrations: [mdx(), sitemap()],
});
