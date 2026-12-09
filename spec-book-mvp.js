function updateSpecProgress() {
    const progress = document.getElementById("specProgress");

    if (!progress) return;

    const total = products.length;
    const completed = products.filter(
        product => product.specFiles && product.specFiles.length > 0
    ).length;

    const percentage = total
        ? Math.round((completed / total) * 100)
        : 0;

    progress.innerHTML = `
        <div class="spec-progress-label">
            ${completed} of ${total} products have spec sheets
        </div>
        <div class="spec-progress-track">
            <div
                class="spec-progress-fill"
                style="width: ${percentage}%">
            </div>
        </div>
    `;
}

function renderProducts() {
    const container = document.getElementById("productsContainer");

    if (!container) return;

    updateSpecProgress();
    
    container.innerHTML = "";

    if (!products.length) {
        container.innerHTML = `
            <div class="empty-state">No products loaded yet</div>
        `;
        return;
    }

    const groups = new Map();

    products.forEach(product => {
        const section = product.section || "Section not identified";

        if (!groups.has(section)) {
            groups.set(section, []);
        }

        groups.get(section).push(product);
    });

    groups.forEach((sectionProducts, sectionName) => {
        const sectionCard = document.createElement("div");
        sectionCard.className = "product-section";

        const heading = document.createElement("h4");
        heading.textContent = sectionName;
        sectionCard.appendChild(heading);

        const table = document.createElement("table");
        table.className = "product-table";
        table.innerHTML = `
            <thead>
                <tr>
                    <th>SKU</th>
                    <th>Brand</th>
                    <th>Model Number</th>
                    <th>Description</th>
                    <th>Spec Sheet PDFs</th>
                    <th>Actions</th>
                </tr>
            </thead>
        `;

        const body = document.createElement("tbody");

        sectionProducts.forEach(product => {
            const row = document.createElement("tr");
            const files = product.specFiles || [];

            const skuCell = document.createElement("td");
            skuCell.textContent = product.sku || "";
            
            const brandCell = document.createElement("td");
            brandCell.textContent = product.brand || "Brand not identified";

            const modelCell = document.createElement("td");
            modelCell.textContent = product.model || "Model not identified";

            const descriptionCell = document.createElement("td");
            descriptionCell.textContent = product.description || "";

            const filesCell = document.createElement("td");
            filesCell.textContent = files.length
                ? files.map(file => file.name).join(", ")
                : "No PDF attached";

            const actionsCell = document.createElement("td");

            const uploadButton = document.createElement("button");
            uploadButton.type = "button";
            uploadButton.className = "upload-spec-button";
            uploadButton.textContent = files.length
                ? "Change PDF(s)"
                : "Upload PDF(s)";

            const fileInput = document.createElement("input");
            fileInput.type = "file";
            fileInput.accept = ".pdf,application/pdf";
            fileInput.multiple = true;
            fileInput.hidden = true;
            fileInput.addEventListener("change", () => {
                product.specFiles = Array.from(fileInput.files || []);
                renderProducts();
            });

            uploadButton.addEventListener("click", () => fileInput.click());

            const deleteButton = document.createElement("button");
            deleteButton.type = "button";
            deleteButton.textContent = "Delete";
            deleteButton.className = "delete-product-button";
            deleteButton.addEventListener("click", () => {
                deleteProduct(products.indexOf(product));
            });

            actionsCell.append(uploadButton, deleteButton, fileInput);
            row.append(
                skuCell,
                brandCell,
                modelCell,
                descriptionCell,
                filesCell,
                actionsCell
            );
            body.appendChild(row);
        });

        table.appendChild(body);

        const wrapper = document.createElement("div");
        wrapper.className = "product-table-wrapper";
        wrapper.appendChild(table);

        sectionCard.append(heading, wrapper);
        container.appendChild(sectionCard);
    });
}

async function createCompressedPdf(pdfBytes, onProgress) {
    const sourcePdf = await pdfjsLib.getDocument({
        data: new Uint8Array(pdfBytes)
    }).promise;

    const compressedPdf = await PDFLib.PDFDocument.create();
    const dpi = 160;
    const jpegQuality = 0.84;

    try {
        for (let pageNumber = 1; pageNumber <= sourcePdf.numPages; pageNumber++) {
            const sourcePage = await sourcePdf.getPage(pageNumber);
            const originalViewport = sourcePage.getViewport({ scale: 1 });

            let scale = dpi / 72;
            const largestSide = Math.max(
                originalViewport.width,
                originalViewport.height
            );

            if (largestSide * scale > 3000) {
                scale = 3000 / largestSide;
            }

            const viewport = sourcePage.getViewport({ scale });
            const canvas = document.createElement("canvas");

            canvas.width = Math.ceil(viewport.width);
            canvas.height = Math.ceil(viewport.height);

            const context = canvas.getContext("2d", { alpha: false });

            if (!context) {
                throw new Error("Could not prepare a PDF page for compression.");
            }

            context.fillStyle = "#ffffff";
            context.fillRect(0, 0, canvas.width, canvas.height);

            await sourcePage.render({
                canvasContext: context,
                viewport,
                background: "#ffffff"
            }).promise;

            const jpegBlob = await new Promise((resolve, reject) => {
                canvas.toBlob(
                    blob => blob
                        ? resolve(blob)
                        : reject(new Error("Could not compress a PDF page.")),
                    "image/jpeg",
                    jpegQuality
                );
            });

            const image = await compressedPdf.embedJpg(
                new Uint8Array(await jpegBlob.arrayBuffer())
            );

            const outputPage = compressedPdf.addPage([
                originalViewport.width,
                originalViewport.height
            ]);

            outputPage.drawImage(image, {
                x: 0,
                y: 0,
                width: originalViewport.width,
                height: originalViewport.height
            });

            canvas.width = 0;
            canvas.height = 0;
            sourcePage.cleanup();

            if (onProgress) {
                onProgress(pageNumber, sourcePdf.numPages);
            }
        }

        return await compressedPdf.save();
    } finally {
        await sourcePdf.destroy();
    }
}

async function restoreTableOfContentsLinks(
    pdfBytes,
    tocPageIndices,
    sectionIndexEntries,
    rowsPerPage,
    pageWidth,
    backToContentsPageIndices,
    contentsPageIndex
) {
    const compressedBook = await PDFLib.PDFDocument.load(pdfBytes);
    const PDFName = PDFLib.PDFName;
    const compressedPages = compressedBook.getPages();
    const annotationsByPage = tocPageIndices.map(() => []);

    sectionIndexEntries.forEach((entry, entryIndex) => {
        const tocPageIndex = Math.floor(entryIndex / rowsPerPage);
        const rowIndex = entryIndex % rowsPerPage;
        const rowY = 710 - rowIndex * 26;

        const tocPage = compressedPages[tocPageIndices[tocPageIndex]];
        const destinationPage = compressedPages[entry.pageNumber - 1];

        if (!tocPage || !destinationPage) return;

        const linkReference = compressedBook.context.register(
            compressedBook.context.obj({
                Type: PDFName.of("Annot"),
                Subtype: PDFName.of("Link"),
                Rect: [54, rowY - 7, pageWidth - 54, rowY + 20],
                Border: [0, 0, 0],
                Dest: [destinationPage.ref, PDFName.of("Fit")]
            })
        );

        annotationsByPage[tocPageIndex].push(linkReference);
    });

    annotationsByPage.forEach((annotations, index) => {
        if (annotations.length) {
            compressedPages[tocPageIndices[index]].node.set(
                PDFName.of("Annots"),
                compressedBook.context.obj(annotations)
            );
        }
    });

    const compressedContentsPage = compressedPages[contentsPageIndex];

backToContentsPageLinks.forEach(({ pageIndex, rect }) => {
    const page = compressedPages[pageIndex];

    if (!page || !compressedContentsPage) return;

    const linkReference = compressedBook.context.register(
        compressedBook.context.obj({
            Type: PDFName.of("Annot"),
            Subtype: PDFName.of("Link"),
            Rect: rect,
            Border: [0, 0, 0],
            Dest: [compressedContentsPage.ref, PDFName.of("Fit")]
        })
    );

    page.node.set(
        PDFName.of("Annots"),
        compressedBook.context.obj([linkReference])
    );
});

    page.node.set(
        PDFName.of("Annots"),
        compressedBook.context.obj([linkReference])
    );
});
    return await compressedBook.save();
}

async function classifySpecPdfPages(file) {
    const pdfData = new Uint8Array(await file.arrayBuffer());
    const pdfDocument = await pdfjsLib.getDocument({ data: pdfData }).promise;
    const pages = [];

    const languageWords = {
        en: new Set([
            "the", "and", "with", "for", "from", "of", "by", "to",
            "are", "is", "includes", "required", "overall", "water",
            "flow", "finish", "please", "each", "not", "maximum",
            "minimum", "weight", "provided", "available", "used"
        ]),
        fr: new Set([
            "le", "la", "les", "des", "du", "un", "une", "de", "et",
            "avec", "pour", "sans", "dans", "sur", "sont", "est",
            "comprend", "finition", "hauteur", "largeur", "profondeur",
            "poids", "veuillez", "selon", "conforme", "fourni"
        ]),
        es: new Set([
            "descripcion", "especificaciones", "rango", "activacion",
            "apagado", "automatico", "despues", "tecnologia", "rociador",
            "retractil", "permite", "pulverizacion", "flujo", "estandares",
            "garantia", "mayoria", "productos", "piezas", "fabricacion",
            "clientes", "consultar", "condiciones", "acabados", "llave",
            "cocina", "funciona", "baterias", "incluidas", "chorro"
        ])
    };

    const languagePhrases = {
        en: [
            "installation instructions",
            "specification sheet",
            "sold separately",
            "overall dimensions",
            "water consumption",
            "not included",
            "must be installed"
        ],
        fr: [
            "fiche technique",
            "instructions installation",
            "vendu separement",
            "dimensions hors tout",
            "consommation eau",
            "non inclus",
            "doit etre installe"
        ],
        es: [
            "rango de activacion",
            "apagado automatico",
            "rociador retractil",
            "permite una activacion",
            "llave de cocina",
            "garantias limitadas",
            "para obtener mas informacion",
            "para preguntas sobre"
        ]
    };

    const countWords = (words, dictionary) =>
        words.reduce(
            (total, word) => total + (dictionary.has(word) ? 1 : 0),
            0
        );

    try {
        for (
            let pageNumber = 1;
            pageNumber <= pdfDocument.numPages;
            pageNumber++
        ) {
            const page = await pdfDocument.getPage(pageNumber);
            const textContent = await page.getTextContent();

            const pageText = textContent.items
                .map(item => item.str || "")
                .join(" ")
                .normalize("NFD")
                .replace(/[\u0300-\u036f]/g, "")
                .replace(/[’']/g, " ")
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, " ")
                .trim();

            const words = pageText.split(/\s+/).filter(Boolean);
            const scores = { en: 0, fr: 0, es: 0 };

            for (const language of ["en", "fr", "es"]) {
                scores[language] =
                    countWords(words, languageWords[language]);

                languagePhrases[language].forEach(phrase => {
                    if (pageText.includes(phrase)) {
                        scores[language] += 3;
                    }
                });
            }

            const rankedLanguages = Object.entries(scores)
                .sort((a, b) => b[1] - a[1]);

            const [topLanguage, topScore] = rankedLanguages[0];
            const secondScore = rankedLanguages[1][1];

            let language = "unknown";

            if (topScore >= 2 && topScore >= secondScore * 1.25) {
                language = topLanguage;
            }

            pages.push({ pageNumber, language });
        }

        // Assign unclear pages only when the surrounding pages agree.
        for (let i = 0; i < pages.length;) {
            if (pages[i].language !== "unknown") {
                i++;
                continue;
            }

            const start = i;

            while (
                i < pages.length &&
                pages[i].language === "unknown"
            ) {
                i++;
            }

            const end = i - 1;
            const languageBefore =
                start > 0 ? pages[start - 1].language : "";
            const languageAfter =
                i < pages.length ? pages[i].language : "";

            if (
                languageBefore &&
                languageBefore === languageAfter
            ) {
                for (let pageIndex = start; pageIndex <= end; pageIndex++) {
                    pages[pageIndex].language = languageBefore;
                }
            }
        }

        return pages;
    } finally {
        await pdfDocument.destroy();
    }
}

async function generateSpecificationBook() {
    if (!window.PDFLib || !PDFLib.PDFDocument) {
        alert("The PDF generator did not load. Refresh the page and try again.");
        return;
    }

    const productsWithFiles = products.filter(
        product => product.specFiles && product.specFiles.length
    );

    if (!productsWithFiles.length) {
        alert("Upload at least one spec sheet PDF before generating the book.");
        return;
    }

    const missingCount = products.length - productsWithFiles.length;

    if (
        missingCount > 0 &&
        !confirm(
            `${missingCount} product(s) do not have a spec sheet attached. Generate a book with the uploaded PDFs only?`
        )
    ) {
        return;
    }

    const button = document.querySelector(".generate-btn");

    if (button) {
        button.disabled = true;
        button.textContent = "Generating PDF...";
    }

    try {
        const { PDFDocument, PDFName, StandardFonts, rgb } = PDFLib;
        const book = await PDFDocument.create();
        const regularFont = await book.embedFont(StandardFonts.Helvetica);
        const boldFont = await book.embedFont(StandardFonts.HelveticaBold);

        const pageWidth = 595;
        const pageHeight = 842;
        const pageSize = [pageWidth, pageHeight];
        const black = rgb(0, 0, 0);
        const white = rgb(1, 1, 1);

        const projectName =
            document.getElementById("projectName")?.value.trim() || "Project";
        const preparedBy =
            document.getElementById("preparedBy")?.value.trim() || "";
        const preparedByEmail =
    document.getElementById("preparedByEmail")?.value.trim() || "";

const quoteNumber =
    document.getElementById("quoteNumber")?.value.trim() || "";

const generatedDate = new Date().toLocaleDateString("en-US", {
    month: "2-digit",
    day: "2-digit",
    year: "numeric"
});

       const logoResponse = await fetch(
    new URL("TheEnsuiteLogo_BlackOnWhite (1).png", window.location.href)
);

if (!logoResponse.ok) {
    throw new Error("The black Ensuite logo could not be loaded.");
}

const logoBitmap = await createImageBitmap(await logoResponse.blob());
const logoCanvas = document.createElement("canvas");
logoCanvas.width = logoBitmap.width;
logoCanvas.height = logoBitmap.height;

const logoContext = logoCanvas.getContext("2d");

if (!logoContext) {
    throw new Error("Could not process the black Ensuite logo.");
}

logoContext.drawImage(logoBitmap, 0, 0);

const logoPng = await new Promise(resolve =>
    logoCanvas.toBlob(resolve, "image/png")
);

if (!logoPng) {
    throw new Error("Could not convert the logo to PNG.");
}

const logoImage = await book.embedPng(
    new Uint8Array(await logoPng.arrayBuffer())
);
        
const emcoLogoResponse = await fetch(
    new URL("Emco-Corporation-1440x283.png", window.location.href)
);

if (!emcoLogoResponse.ok) {
    throw new Error("The EMCO logo could not be loaded.");
}

const emcoLogoImage = await book.embedPng(
    new Uint8Array(await emcoLogoResponse.arrayBuffer())
);

        function drawCenteredText(page, text, y, size, font, color) {
            const textWidth = font.widthOfTextAtSize(text, size);

            page.drawText(text, {
                x: (pageWidth - textWidth) / 2,
                y,
                size,
                font,
                color
            });
        }

      function drawLogo(page) {
    const maxWidth = 150;
    const maxHeight = 60;
    const scale = Math.min(
        maxWidth / logoImage.width,
        maxHeight / logoImage.height
    );

    const logoWidth = logoImage.width * scale;
    const logoHeight = logoImage.height * scale;

    page.drawImage(logoImage, {
        x: pageWidth - logoWidth - 42,
        y: 55,
        width: logoWidth,
        height: logoHeight
    });
}

function drawEmcoLogo(page) {
    const maxWidth = 160;
    const maxHeight = 36;
    const scale = Math.min(
        maxWidth / emcoLogoImage.width,
        maxHeight / emcoLogoImage.height
    );

    const logoWidth = emcoLogoImage.width * scale;
    const logoHeight = emcoLogoImage.height * scale;

    page.drawImage(emcoLogoImage, {
        x: 42,
        y: 69,
        width: logoWidth,
        height: logoHeight
    });
}

        const cover = book.addPage(pageSize);

    function drawCenteredWrappedText(page, text, topY, maxWidth, size, font, color) {
    const words = text.trim().split(/\s+/);

    function wrapAtSize(fontSize) {
        const lines = [];
        let currentLine = "";

        for (const word of words) {
            const candidate = currentLine
                ? `${currentLine} ${word}`
                : word;

            if (
                currentLine &&
                font.widthOfTextAtSize(candidate, fontSize) > maxWidth
            ) {
                lines.push(currentLine);
                currentLine = word;
            } else {
                currentLine = candidate;
            }
        }

        if (currentLine) lines.push(currentLine);
        return lines;
    }

    let fontSize = size;
    let lines = wrapAtSize(fontSize);

    while (lines.length > 2 && fontSize > 12) {
        fontSize -= 1;
        lines = wrapAtSize(fontSize);
    }

    const lineHeight = fontSize * 1.25;
    const firstLineY = lines.length > 1 ? topY - 15 : topY;

    lines.forEach((line, index) => {
        drawCenteredText(
            page,
            line,
            firstLineY - index * lineHeight,
            fontSize,
            font,
            color
        );
    });
}
    drawCenteredWrappedText(
    cover,
    projectName.toUpperCase(),
    735,
    pageWidth - 100,
    20,
    regularFont,
    black
);

const specificationTitle = "SPECIFICATION";

drawCenteredText(
    cover,
    specificationTitle,
    495,
    44,
    boldFont,
    black
);

const sheetsTitle = "SHEETS";
const sheetsFontSize = 26;
const letterSpacing = 7;

const sheetsTextWidth =
    [...sheetsTitle].reduce(
        (width, letter) =>
            width + boldFont.widthOfTextAtSize(letter, sheetsFontSize),
        0
    ) +
    (sheetsTitle.length - 1) * letterSpacing;

const sheetsStartX = (pageWidth - sheetsTextWidth) / 2;
let letterX = sheetsStartX;

for (const letter of sheetsTitle) {
    cover.drawText(letter, {
        x: letterX,
        y: 450,
        size: sheetsFontSize,
        font: boldFont,
        color: black
    });

    letterX +=
        boldFont.widthOfTextAtSize(letter, sheetsFontSize) +
        letterSpacing;
}

const titleGold = rgb(0.72, 0.58, 0.33);
const lineWidth = 110;
const lineGap = 18;
const lineY = 460;

cover.drawRectangle({
    x: sheetsStartX - lineGap - lineWidth,
    y: lineY,
    width: lineWidth,
    height: 2.5,
    color: titleGold
});

cover.drawRectangle({
    x: sheetsStartX + sheetsTextWidth + lineGap,
    y: lineY,
    width: lineWidth,
    height: 2.5,
    color: titleGold
});
   const coverDetails = [];

if (quoteNumber) {
    coverDetails.push({ label: "Quote / Order Confirmation Number", value: quoteNumber });
}

[
    {
    checkbox: "includeCustomer",
    input: "customer",
    label: "Customer"
},
    
    {
        checkbox: "includePlumbingContractor",
        input: "plumbingContractor",
        label: "Plumber"
    },
    {
        checkbox: "includeBuilder",
        input: "builder",
        label: "Builder"
    },
    {
        checkbox: "includeDesigner",
        input: "designer",
        label: "Designer"
            },
        {
    checkbox: "includeVersion",
    input: "version",
    label: "Version"
}

].forEach(field => {
    const includeField =
        document.getElementById(field.checkbox)?.checked || false;
    const value = document.getElementById(field.input)?.value.trim() || "";

    if (includeField && value) {
        coverDetails.push({ label: field.label, value });
    }
});

coverDetails.push({ label: "Submittal Date", value: generatedDate });

if (preparedBy || preparedByEmail) {
    coverDetails.push({
        label: "Prepared By",
        value: preparedBy,
        email: preparedByEmail
    });
}

let detailY = 380;

coverDetails.forEach(detail => {
    cover.drawText(detail.label, {
        x: 56,
        y: detailY,
        size: 11,
        font: boldFont,
        color: black
    });

    if (detail.value) {
        cover.drawText(detail.value, {
            x: 280,
            y: detailY,
            size: 12,
            font: regularFont,
            color: black,
            maxWidth: 255
        });
    }

    if (detail.email) {
        cover.drawText(detail.email, {
            x: 280,
            y: detailY - 14,
            size: 10,
            font: regularFont,
            color: black,
            maxWidth: 255
        });
    }

    const rowHeight = 30;

    cover.drawRectangle({
        x: 56,
        y: detailY - 16,
        width: pageWidth - 112,
        height: 0.6,
        color: rgb(0.82, 0.82, 0.82)
    });

    detailY -= rowHeight;
});

drawLogo(cover);
drawEmcoLogo(cover);

        // Keep sections in the same order as the quote.
        const sectionNames = [];

        (detectedSections || []).forEach(section => {
            if (
                productsWithFiles.some(
                    product => product.section === section.title
                ) &&
                !sectionNames.includes(section.title)
            ) {
                sectionNames.push(section.title);
            }
        });

        productsWithFiles.forEach(product => {
            const name = product.section || "Other Products";

            if (!sectionNames.includes(name)) {
                sectionNames.push(name);
            }
        });
const shouldCreateTableOfContents = sectionNames.length >= 3;
const tableOfContentsRowsPerPage = 22;

const tableOfContentsPages = shouldCreateTableOfContents
    ? Array.from(
        {
            length: Math.ceil(
                sectionNames.length / tableOfContentsRowsPerPage
            )
        },
        () => book.addPage(pageSize)
    )
    : [];

const sectionIndexEntries = [];
        let addedPdfCount = 0;
        const selectedLanguage =
    document.getElementById("specSheetLanguage")?.value || "both";

       const backToContentsLinks = [];
const backButtonGold = rgb(0.69, 0.54, 0.28);

function drawBackToContentsButton(page, x, y) {
    const label = "Back to Contents";
    const fontSize = 11;
    const textWidth = regularFont.widthOfTextAtSize(label, fontSize);

    page.drawText(label, {
        x,
        y,
        size: fontSize,
        font: regularFont,
        color: backButtonGold
    });

    page.drawRectangle({
        x,
        y: y - 2,
        width: textWidth,
        height: 0.8,
        color: backButtonGold
    });

    backToContentsLinks.push({
        page,
        rect: [
            x - 4,
            y - 5,
            x + textWidth + 4,
            y + fontSize + 4
        ]
    });
}
        
        for (const sectionName of sectionNames) {
            const sectionProducts = productsWithFiles.filter(
                product =>
                    (product.section || "Other Products") === sectionName
            );

            if (!sectionProducts.length) continue;

            // Section divider page
            const divider = book.addPage(pageSize);

            if (shouldCreateTableOfContents) {
    sectionIndexEntries.push({
        title: sectionName,
        pageNumber: book.getPageCount(),
        destinationPage: divider
    });
}
            
const spacedSectionName = sectionName
    .toUpperCase()
    .replace(/([A-Z])/g, "$1 ")
    .trim();

let titleSize = 24;

while (
    boldFont.widthOfTextAtSize(spacedSectionName, titleSize) > pageWidth - 80 &&
    titleSize > 12
) {
    titleSize -= 1;
}

divider.drawRectangle({
    x: 0,
    y: 600,
    width: 180,
    height: 3,
    color: black
});

drawCenteredText(
    divider,
    spacedSectionName,
    442,
    titleSize,
    boldFont,
    black
);

if (shouldCreateTableOfContents) {
    const labelWidth = regularFont.widthOfTextAtSize(
        "Back to Contents",
        11
    );

    drawBackToContentsButton(
        divider,
        (pageWidth - labelWidth) / 2,
        442 - titleSize - 24
    );
}

divider.drawRectangle({
    x: pageWidth - 180,
    y: 340,
    width: 180,
    height: 3,
    color: black
});
            
divider.drawRectangle({
    x: pageWidth - 180,
    y: 340,
    width: 180,
    height: 3,
    color: black
});

drawLogo(divider);
drawEmcoLogo(divider);
            if (shouldCreateTableOfContents) {
}

            // Append the PDFs assigned to this section.
            for (const product of sectionProducts) {
                for (const file of product.specFiles || []) {
                const source = await PDFDocument.load(await file.arrayBuffer());
let pageIndices = source.getPageIndices();

let classifiedPages = [];

try {
    classifiedPages = await classifySpecPdfPages(file);
} catch (error) {
    console.warn(`Could not classify language in "${file.name}".`, error);
}

const detectedLanguages = [...new Set(
    classifiedPages
        .filter(page => ["en", "fr", "es"].includes(page.language))
        .map(page => page.language)
)];

if (detectedLanguages.length > 1) {
    const selectedLanguage = file.specSheetLanguageChoice;

    if (!detectedLanguages.includes(selectedLanguage)) {
        alert(`Choose a language for "${file.name}" in the review table.`);
        return;
    }

    pageIndices = classifiedPages
        .filter(page =>
            page.language === selectedLanguage ||
            page.language === "unknown"
        )
        .map(page => page.pageNumber - 1);
}

const copiedPages = await book.copyPages(source, pageIndices);
copiedPages.forEach(page => {
    book.addPage(page);

    if (shouldCreateTableOfContents) {
        const { width, height } = page.getSize();
        const labelWidth = regularFont.widthOfTextAtSize(
            "Back to Contents",
            11
        );

        drawBackToContentsButton(
            page,
            width - labelWidth - 20,
            height - 28
        );
    }
});
                    
addedPdfCount += 1;
        }
    }
}

        if (shouldCreateTableOfContents) {
    const annotationsByPage = tableOfContentsPages.map(() => []);

   tableOfContentsPages.forEach(page => {
    page.drawText("TABLE OF CONTENTS", {
        x: 60,
        y: 770,
        size: 24,
        font: boldFont,
        color: black
    });

    page.drawRectangle({
        x: 60,
        y: 748,
        width: pageWidth - 120,
        height: 1,
        color: rgb(0.82, 0.82, 0.82)
    });

    page.drawText("Click a section name to jump to it.", {
        x: 60,
        y: 728,
        size: 11,
        font: regularFont,
        color: black
    });
});

    sectionIndexEntries.forEach((entry, entryIndex) => {
        const tocPageIndex = Math.floor(
            entryIndex / tableOfContentsRowsPerPage
        );
        const rowIndex = entryIndex % tableOfContentsRowsPerPage;
        const tocPage = tableOfContentsPages[tocPageIndex];
        const rowY = 710 - rowIndex * 26;

        const title = entry.title.toUpperCase();
        let titleSize = 14;

        while (
            boldFont.widthOfTextAtSize(title, titleSize) > pageWidth - 170 &&
            titleSize > 10
        ) {
            titleSize -= 1;
        }

        const titleWidth = boldFont.widthOfTextAtSize(title, titleSize);
const tocGold = rgb(0.69, 0.54, 0.28);

tocPage.drawText(title, {
    x: 60,
    y: rowY,
    size: titleSize,
    font: boldFont,
    color: tocGold
});

tocPage.drawRectangle({
    x: 60,
    y: rowY - 3,
    width: titleWidth,
    height: 1,
    color: tocGold
});

        const pageNumberText = String(entry.pageNumber);
        const pageNumberWidth =
            boldFont.widthOfTextAtSize(pageNumberText, 14);

        tocPage.drawText(pageNumberText, {
            x: pageWidth - 60 - pageNumberWidth,
            y: rowY,
            size: 14,
            font: boldFont,
            color: black
        });

        tocPage.drawRectangle({
            x: 60,
            y: rowY - 8,
            width: pageWidth - 120,
            height: 0.6,
            color: rgb(0.86, 0.86, 0.86)
        });

        const linkReference = book.context.register(
            book.context.obj({
                Type: "Annot",
                Subtype: "Link",
                Rect: [
                    54,
                    rowY - 7,
                    pageWidth - 54,
                    rowY + 20
                ],
                Border: [0, 0, 0],
                Dest: [
                    entry.destinationPage.ref,
                    PDFName.of("Fit")
                ]
            })
        );

        annotationsByPage[tocPageIndex].push(linkReference);
    });

    annotationsByPage.forEach((annotations, pageIndex) => {
        if (annotations.length) {
            tableOfContentsPages[pageIndex].node.set(
                PDFName.of("Annots"),
                book.context.obj(annotations)
            );
        }
    });
         const contentsPage = tableOfContentsPages[0];

backToContentsLinks.forEach(({ page, rect }) => {
    const linkReference = book.context.register(
        book.context.obj({
            Type: PDFLib.PDFName.of("Annot"),
            Subtype: PDFLib.PDFName.of("Link"),
            Rect: rect,
            Border: [0, 0, 0],
            Dest: [contentsPage.ref, PDFLib.PDFName.of("Fit")]
        })
    );

    const annotations = page.node.lookup(
        PDFLib.PDFName.of("Annots")
    );

    if (annotations) {
        annotations.push(linkReference);
    } else {
        page.node.set(
            PDFLib.PDFName.of("Annots"),
            book.context.obj([linkReference])
        );
    }
});

    const annotations = page.node.lookup(
        PDFLib.PDFName.of("Annots")
    );

    if (annotations) {
        annotations.push(linkReference);
    } else {
        page.node.set(
            PDFLib.PDFName.of("Annots"),
            book.context.obj([linkReference])
        );
    }
});
            
}
        const tableOfContentsPageIndices = tableOfContentsPages.map(page =>
    book.getPages().findIndex(existingPage => existingPage.ref === page.ref)
);

        const bookPages = book.getPages();

const backToContentsPageLinks = backToContentsLinks.map(({ page, rect }) => ({
    pageIndex: bookPages.findIndex(bookPage => bookPage.ref === page.ref),
    rect
}));

const contentsPageIndex = bookPages.findIndex(
    page => page.ref === tableOfContentsPages[0]?.ref
);
        
        const pdfBytes = await book.save();
let finalPdfBytes = pdfBytes;
let fileSuffix = "";
let compressedSuccessfully = false;

const chooseCompressed = confirm(
    `The specification book is ready (${(pdfBytes.length / 1024 / 1024).toFixed(2)} MB).\n\n` +
    "Choose OK to download a compressed copy for email. Its text will not be selectable.\n\n" +
    "Choose Cancel to download the original-quality PDF."
);

if (chooseCompressed) {
    try {
        if (button) {
            button.textContent = "Compressing PDF...";
        }

        const compressedBytes = await createCompressedPdf(
            pdfBytes,
            (currentPage, totalPages) => {
                if (button) {
                    button.textContent =
                        `Compressing page ${currentPage} of ${totalPages}...`;
                }
            }
        );

        const compressedBytesWithLinks = shouldCreateTableOfContents
    ? await restoreTableOfContentsLinks(
        compressedBytes,
        tableOfContentsPageIndices,
        sectionIndexEntries,
        tableOfContentsRowsPerPage,
        pageWidth,
        backToContentsPageIndices,
contentsPageIndex
    )
    : compressedBytes;

if (compressedBytesWithLinks.length < pdfBytes.length) {
            finalPdfBytes = compressedBytesWithLinks;
            fileSuffix = "-Compressed";
            compressedSuccessfully = true;
        } else {
            alert("Compression did not reduce the file size. The original PDF will be downloaded.");
        }
    } catch (compressionError) {
        console.error("PDF compression error:", compressionError);
        alert("The compressed copy could not be created. The original PDF will be downloaded.");
    }
}

const blob = new Blob([finalPdfBytes], {
    type: "application/pdf"
});

const downloadUrl = URL.createObjectURL(blob);
const downloadLink = document.createElement("a");
const fileBaseName = projectName
    .trim()
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/^-|-$/g, "");

downloadLink.href = downloadUrl;
downloadLink.download =
    `${fileBaseName || "Specification-Book"}${fileSuffix}.pdf`;

document.body.appendChild(downloadLink);
downloadLink.click();
downloadLink.remove();

setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);

if (compressedSuccessfully) {
    const originalSize = (pdfBytes.length / 1024 / 1024).toFixed(2);
    const compressedSize = (finalPdfBytes.length / 1024 / 1024).toFixed(2);

    alert(
        `Specification book created with ${addedPdfCount} uploaded PDF file(s).\n\n` +
        `Original: ${originalSize} MB\nCompressed: ${compressedSize} MB`
    );
} else {
    alert(
        `Specification book created with ${addedPdfCount} uploaded PDF file(s).`
    );
}
    } catch (error) {
        console.error("Specification book error:", error);

        alert(
            "Could not create the specification book.\n\n" +
            (error?.message || String(error))
        );
    } finally {
        if (button) {
            button.disabled = false;
            button.textContent = "Generate Specification Book";
        }
    }
}

function escapeSpecificationReviewText(value) {
    return String(value || "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[character]);
}

function includeOptionalCoverField(checkboxId) {
    const checkbox = document.getElementById(checkboxId);

    if (!checkbox) return;

    checkbox.checked = true;
    showSpecificationReview();
}

function formatPageRanges(pageNumbers) {
    if (!pageNumbers.length) return "none";

    const sortedPages = [...pageNumbers].sort((a, b) => a - b);
    const ranges = [];
    let start = sortedPages[0];
    let end = sortedPages[0];

    for (let i = 1; i < sortedPages.length; i++) {
        const page = sortedPages[i];

        if (page === end + 1) {
            end = page;
        } else {
            ranges.push(start === end ? `${start}` : `${start}–${end}`);
            start = page;
            end = page;
        }
    }

    ranges.push(start === end ? `${start}` : `${start}–${end}`);
    return ranges.join(", ");
}

function setSpecSheetLanguageChoice(productIndex, fileIndex, language) {
    const file = products[productIndex]?.specFiles?.[fileIndex];

    if (file) {
        file.specSheetLanguageChoice = language;
    }
}

async function showSpecificationReview() {
    const reviewCard = document.getElementById("specificationReviewCard");
    const reviewContent = document.getElementById("specificationReviewContent");

    if (!reviewCard || !reviewContent) return;

    const reviewTriggerButton =
    document.getElementById("reviewSpecificationButton");

if (reviewTriggerButton) {
    reviewTriggerButton.hidden = true;
}

reviewCard.hidden = false;
reviewContent.textContent = "Checking the language versions in spec sheets...";
reviewCard.scrollIntoView({ behavior: "smooth", block: "start" });
    
    const plumberInput =
        document.getElementById("plumbingContractor") ||
        document.getElementById("plumber");

    const coverFields = [
    { label: "Project Name", inputId: "projectName" },
    { label: "Quote / Order Confirmation Number", inputId: "quoteNumber" },
    {
        label: "Customer",
        inputId: "customer",
        checkboxId: "includeCustomer"
    },
    {
        label: "Plumber",
        inputId: plumberInput?.id || "plumber",
        checkboxId: "includePlumbingContractor"
    },
    { label: "Builder", inputId: "builder", checkboxId: "includeBuilder" },
    { label: "Designer", inputId: "designer", checkboxId: "includeDesigner" },
    { label: "Version", inputId: "version", checkboxId: "includeVersion" },
    { label: "Prepared By", inputId: "preparedBy" },
    { label: "Prepared By Email", inputId: "preparedByEmail" }
];

const coverRows = coverFields.map(field => {
    const value =
        document.getElementById(field.inputId)?.value.trim() || "";

    const checkbox = field.checkboxId
        ? document.getElementById(field.checkboxId)
        : null;

    let status;
    let includeButton = "";

    if (!field.checkboxId) {
        status = value ? "Included" : "Empty";
    } else if (!checkbox?.checked) {
        status = "Not selected";

        if (value) {
            includeButton = `
                <button
                    type="button"
                    class="btn-outline"
                    onclick="includeOptionalCoverField('${field.checkboxId}')">
                    Include
                </button>
            `;
        }
    } else if (!value) {
        status = "Selected, but empty";
    } else {
        status = "Selected and included";
    }

    return `
        <tr>
            <th>${escapeSpecificationReviewText(field.label)}</th>
            <td>${escapeSpecificationReviewText(value || "—")}</td>
            <td>
                ${escapeSpecificationReviewText(status)}
                ${includeButton}
            </td>
        </tr>
    `;
}).join("");

    const sectionCount = Array.isArray(detectedSections)
        ? detectedSections.length
        : 0;

    const productList = Array.isArray(products) ? products : [];
    const missingSpecs = productList.filter(
        product => !product.specFiles || product.specFiles.length === 0
    ).length;

  const productRows = (await Promise.all(
    productList.map(async (product, productIndex) => {
        const files = product.specFiles || [];

        const fileReports = await Promise.all(
            files.map(async (file, fileIndex) => {
                try {
                    const pages = await classifySpecPdfPages(file);
                    const languageLabels = {
                        en: "English",
                        fr: "Français",
                        es: "Español"
                    };

                    const detectedLanguages = ["en", "fr", "es"]
                        .map(language => ({
                            language,
                            pageNumbers: pages
                                .filter(page => page.language === language)
                                .map(page => page.pageNumber)
                        }))
                        .filter(item => item.pageNumbers.length > 0);

                    const unclearPages = pages
                        .filter(page => page.language === "unknown")
                        .map(page => page.pageNumber);

                    if (detectedLanguages.length > 1) {
                        const counts = detectedLanguages.map(
                            item => item.pageNumbers.length
                        );
                        const largestCount = Math.max(...counts);
                        const mostCommon = detectedLanguages.filter(
                            item => item.pageNumbers.length === largestCount
                        );

                        let choice = detectedLanguages.some(
                            item => item.language === file.specSheetLanguageChoice
                        )
                            ? file.specSheetLanguageChoice
                            : "";

                        if (!choice && mostCommon.length === 1) {
                            choice = mostCommon[0].language;
                        }

                        file.specSheetLanguageChoice = choice;

                        const languageSummary = detectedLanguages
                            .map(item =>
                                `${languageLabels[item.language]}: ${formatPageRanges(item.pageNumbers)}`
                            )
                            .join(" · ");

                        const languageOptions = detectedLanguages
                            .map(item => `
                                <option
                                    value="${item.language}"
                                    ${choice === item.language ? "selected" : ""}>
                                    ${languageLabels[item.language]}
                                </option>
                            `)
                            .join("");

                        return `
                            <div>
                                <strong>${escapeSpecificationReviewText(file.name)}</strong>
                                <div>${languageSummary}</div>
                                <label>
                                    Language:
                                    <select
                                        aria-label="Language for ${escapeSpecificationReviewText(file.name)}"
                                        onchange="setSpecSheetLanguageChoice(${productIndex}, ${fileIndex}, this.value)">
                                        <option value="" disabled ${choice ? "" : "selected"}>
                                            Choose one
                                        </option>
                                        ${languageOptions}
                                    </select>
                                </label>
                                ${unclearPages.length
                                    ? "<small>Unclear pages will be kept.</small>"
                                    : ""}
                            </div>
                        `;
                    }

                    if (detectedLanguages.length === 1) {
                        const item = detectedLanguages[0];

                        return `
                            <div>
                                <strong>${escapeSpecificationReviewText(file.name)}</strong>
                                <div>
                                    ${languageLabels[item.language]} ·
                                    ${item.pageNumbers.length} page(s)
                                </div>
                            </div>
                        `;
                    }

                    return `
                        <div>
                            <strong>${escapeSpecificationReviewText(file.name)}</strong>
                            <div>Language not detected · all pages will be kept</div>
                        </div>
                    `;
                } catch (error) {
                    return `
                        <div>
                            <strong>${escapeSpecificationReviewText(file.name)}</strong>
                            <div>Language not detected · all pages will be kept</div>
                        </div>
                    `;
                }
            })
        );

        const specStatus = fileReports.length
            ? fileReports.join("<br>")
            : "Missing spec sheet";

        return `
            <tr>
                <td>${escapeSpecificationReviewText(product.section || "Section not identified")}</td>
                <td>${escapeSpecificationReviewText(product.brand || "Brand not identified")}</td>
                <td>${escapeSpecificationReviewText(product.model || "Model not identified")}</td>
                <td>${specStatus}</td>
            </tr>
        `;
    })
)).join("");
             
    reviewContent.innerHTML = `
        <h4>Cover Information</h4>
        <table class="product-table">
    <thead>
        <tr>
            <th>Field</th>
            <th>Value</th>
            <th>Cover status</th>
        </tr>
    </thead>
    <tbody>${coverRows}</tbody>
</table>

        <h4>Products and Spec Sheets</h4>
        <p>Sections detected: ${sectionCount} · Products: ${productList.length}</p>
        <p>${missingSpecs
            ? `${missingSpecs} product(s) do not have a spec sheet attached.`
            : "All products have a spec sheet attached."}</p>

        <table class="product-table">
            <thead>
                <tr>
                    <th>Section</th>
                    <th>Brand</th>
                    <th>Model</th>
                    <th>Spec Sheet</th>
                </tr>
            </thead>
            <tbody>
                ${productRows || "<tr><td colspan='4'>No products added yet.</td></tr>"}
            </tbody>
        </table>
    `;

    reviewCard.hidden = false;

    const reviewButton = document.getElementById("reviewSpecificationButton");
    if (reviewButton) reviewButton.hidden = true;

    reviewCard.scrollIntoView({ behavior: "smooth", block: "start" });
}

function hideSpecificationReview() {
    const reviewCard = document.getElementById("specificationReviewCard");
    const reviewButton = document.getElementById("reviewSpecificationButton");

    if (reviewCard) reviewCard.hidden = true;
    if (reviewButton) {
        reviewButton.hidden = false;
        reviewButton.scrollIntoView({ behavior: "smooth", block: "center" });
    }
}

renderProducts();
