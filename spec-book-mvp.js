function renderProducts() {
    const container = document.getElementById("productsContainer");

    if (!container) return;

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
        const navy = rgb(0.07, 0.15, 0.27);
        const gold = rgb(0.78, 0.65, 0.40);
        const white = rgb(1, 1, 1);

        const projectName =
            document.getElementById("projectName")?.value.trim() || "Project";
        const preparedBy =
            document.getElementById("preparedBy")?.value.trim() || "";

        const logoElement = document.querySelector(".logo");

        if (!logoElement?.src) {
            throw new Error("The Ensuite logo was not found on the page.");
        }

        const logoResponse = await fetch(logoElement.src);

        if (!logoResponse.ok) {
            throw new Error("The Ensuite logo could not be loaded.");
        }

        const logoBytes = new Uint8Array(await logoResponse.arrayBuffer());
        const logoImage = await book.embedPng(logoBytes);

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

        function drawLogoPanel(page) {
            page.drawRectangle({
                x: 0,
                y: 0,
                width: pageWidth,
                height: 120,
                color: navy
            });

            const scale = Math.min(
                300 / logoImage.width,
                76 / logoImage.height
            );
            const logoWidth = logoImage.width * scale;
            const logoHeight = logoImage.height * scale;

            page.drawImage(logoImage, {
                x: (pageWidth - logoWidth) / 2,
                y: 22 + (76 - logoHeight) / 2,
                width: logoWidth,
                height: logoHeight
            });
        }

        // Cover page
        const cover = book.addPage(pageSize);

        drawCenteredText(
            cover,
            projectName.toUpperCase(),
            735,
            20,
            regularFont,
            navy
        );

        cover.drawRectangle({
            x: 0,
            y: 600,
            width: 165,
            height: 4,
            color: navy
        });

        cover.drawRectangle({
            x: pageWidth - 165,
            y: 340,
            width: 165,
            height: 4,
            color: navy
        });

        drawCenteredText(
            cover,
            "SPECIFICATIONS",
            465,
            30,
            boldFont,
            navy
        );

        drawCenteredText(
            cover,
            "SHEET",
            420,
            26,
            boldFont,
            navy
        );

        drawCenteredText(
            cover,
            "Elaborated by",
            220,
            13,
            boldFont,
            navy
        );

        if (preparedBy) {
            drawCenteredText(
                cover,
                preparedBy,
                192,
                17,
                regularFont,
                navy
            );
        }

        drawLogoPanel(cover);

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

            drawCenteredText(
                divider,
                sectionName.toUpperCase(),
                430,
                25,
                boldFont,
                navy
            );

            drawLogoPanel(divider);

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
        console.error(error);
        alert(
            "Could not create the specification book. Check that the logo and attached files are available and that the files are valid PDFs."
        );
    } finally {
        if (button) {
            button.disabled = false;
            button.textContent = "Generate Specification Book";
        }
    }
}
}

renderProducts();
