/** @type {import('typedoc').TypeDocOptions} */
module.exports = {
    "entryPoints": [
        "libs/*"
    ],
    "name": "Octra libraries",
    "entryPointStrategy": "packages",
    "includeVersion": true,
    "out": "docs",
    readme: "libs/README.md",
    plugin: ["typedoc-plugin-replace-text"]
};





