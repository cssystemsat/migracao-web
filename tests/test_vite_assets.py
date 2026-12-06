"""vite_assets.tags(): tags das telas React no index.html a partir do
manifest.json do build do Vite (static/dist/)."""
import json
import os
import tempfile
import unittest
from unittest.mock import patch

import app
import vite_assets


class TestViteAssets(unittest.TestCase):
    def _pasta_com(self, manifest):
        pasta = tempfile.mkdtemp()
        with open(os.path.join(pasta, "manifest.json"), "w", encoding="utf-8") as f:
            json.dump(manifest, f)
        return pasta

    def test_sem_build_devolve_vazio(self):
        self.assertEqual(str(vite_assets.tags(pasta=tempfile.mkdtemp(), servidor_dev="")), "")

    def test_manifest_gera_script_module_com_hash(self):
        pasta = self._pasta_com({"src/main.tsx": {"file": "assets/main-abc123.js", "isEntry": True}})
        html = str(vite_assets.tags(pasta=pasta, servidor_dev=""))
        self.assertEqual(html, '<script type="module" src="/static/dist/assets/main-abc123.js"></script>')

    def test_css_e_imports_da_entrada(self):
        pasta = self._pasta_com({
            "src/main.tsx": {"file": "assets/main-1.js", "isEntry": True, "imports": ["_comum.js"], "css": ["assets/main-1.css"]},
            "_comum.js": {"file": "assets/comum-2.js", "css": ["assets/comum-2.css"]},
        })
        html = str(vite_assets.tags(pasta=pasta, servidor_dev=""))
        self.assertEqual(html.splitlines(), [
            '<link rel="stylesheet" href="/static/dist/assets/comum-2.css">',
            '<link rel="stylesheet" href="/static/dist/assets/main-1.css">',
            '<link rel="modulepreload" href="/static/dist/assets/comum-2.js">',
            '<script type="module" src="/static/dist/assets/main-1.js"></script>',
        ])

    def test_servidor_dev_aponta_para_o_vite(self):
        html = str(vite_assets.tags(pasta=tempfile.mkdtemp(), servidor_dev="http://localhost:5173/"))
        self.assertIn('src="http://localhost:5173/@vite/client"', html)
        self.assertIn('src="http://localhost:5173/src/main.tsx"', html)
        self.assertIn("__vite_plugin_react_preamble_installed__", html)

    def test_index_html_renderiza_com_e_sem_build(self):
        template = app.app.jinja_env.from_string("{{ vite_tags() }}")
        with patch.object(vite_assets.tags, "__defaults__", (tempfile.mkdtemp(), None)), patch.dict(os.environ, {"VITE_DEV_SERVER": ""}):
            self.assertEqual(template.render(), "")
        pasta = self._pasta_com({"src/main.tsx": {"file": "assets/m.js"}})
        with patch.object(vite_assets.tags, "__defaults__", (pasta, None)), patch.dict(os.environ, {"VITE_DEV_SERVER": ""}):
            self.assertIn("/static/dist/assets/m.js", template.render())


if __name__ == "__main__":
    unittest.main()
