const express = require('express');
const spec = require('../docs/openapi');
const router = express.Router();
const page = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>SkillSprout API docs</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui.css"></head>
<body><div id="swagger-ui"></div>
<script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
<script>window.ui = SwaggerUIBundle({ url: 'openapi.json', dom_id: '#swagger-ui', deepLinking: true });</script></body></html>`;
router.get('/openapi.json', (req, res) => res.json(spec));
router.get('/', (req, res) => res.type('html').send(page));
module.exports = router;
