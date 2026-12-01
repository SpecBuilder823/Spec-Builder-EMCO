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
        const { PDFDocument, StandardFonts, rgb } = PDFLib;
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
    const maxWidth = 230;
    const maxHeight = 90;
    const scale = Math.min(
        maxWidth / logoImage.width,
        maxHeight / logoImage.height
    );

    const logoWidth = logoImage.width * scale;
    const logoHeight = logoImage.height * scale;

    page.drawImage(logoImage, {
        x: (pageWidth - logoWidth) / 2,
        y: 75,
        width: logoWidth,
        height: logoHeight
    });
}

        const cover = book.addPage(pageSize);

drawCenteredText(
    cover,
    projectName.toUpperCase(),
    735,
    20,
    regularFont,
    black
);

cover.drawRectangle({
    x: 0,
    y: 600,
    width: 165,
    height: 2,
    color: black
});

cover.drawRectangle({
    x: pageWidth - 165,
    y: 340,
    width: 165,
    height: 2,
    color: black
});

drawCenteredText(
    cover,
    "SPECIFICATIONS",
    465,
    30,
    boldFont,
    black
);

drawCenteredText(
    cover,
    "SHEET",
    420,
    26,
    boldFont,
    black
);

drawCenteredText(
    cover,
    "Elaborated by",
    220,
    13,
    boldFont,
    black
);

if (preparedBy) {
    drawCenteredText(
        cover,
        preparedBy,
        192,
        17,
        regularFont,
        black
    );
}

drawLogo(cover);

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

        let addedPdfCount = 0;

        for (const sectionName of sectionNames) {
            const sectionProducts = productsWithFiles.filter(
                product =>
                    (product.section || "Other Products") === sectionName
            );

            if (!sectionProducts.length) continue;

            // Section divider page
            const divider = book.addPage(pageSize);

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

divider.drawRectangle({
    x: pageWidth - 180,
    y: 340,
    width: 180,
    height: 3,
    color: black
});

drawLogo(divider);

            // Append the PDFs assigned to this section.
            for (const product of sectionProducts) {
                for (const file of product.specFiles || []) {
                    const source = await PDFDocument.load(
                        await file.arrayBuffer()
                    );

                    const copiedPages = await book.copyPages(
                        source,
                        source.getPageIndices()
                    );

                    copiedPages.forEach(page => book.addPage(page));
                    addedPdfCount += 1;
                }
            }
        }

        const pdfBytes = await book.save();
        const blob = new Blob([pdfBytes], {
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
            `${fileBaseName || "Specification-Book"}.pdf`;

        document.body.appendChild(downloadLink);
        downloadLink.click();
        downloadLink.remove();

        setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);

        alert(
            `Specification book created with ${addedPdfCount} uploaded PDF file(s).`
        );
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

renderProducts();
