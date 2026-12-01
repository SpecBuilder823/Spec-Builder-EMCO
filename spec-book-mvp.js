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
    if (!window.PDFLib) {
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
            `${missingCount} product(s) have no PDF attached. Generate the book with uploaded PDFs only?`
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
        const pageSize = [612, 792];
        const navy = rgb(0.07, 0.15, 0.27);
        const gold = rgb(0.78, 0.65, 0.40);

        const projectName =
            document.getElementById("projectName")?.value.trim() || "";
        const preparedBy =
            document.getElementById("preparedBy")?.value.trim() || "";

        const cover = book.addPage(pageSize);
        cover.drawRectangle({
            x: 0,
            y: 540,
            width: 612,
            height: 252,
            color: navy
        });
        cover.drawRectangle({
            x: 56,
            y: 525,
            width: 500,
            height: 4,
            color: gold
        });
        cover.drawText("SPECIFICATION BOOK", {
            x: 56,
            y: 650,
            size: 26,
            font: boldFont,
            color: rgb(1, 1, 1)
        });
        cover.drawText("THE ENSUITE", {
            x: 56,
            y: 610,
            size: 15,
            font: regularFont,
            color: rgb(1, 1, 1)
        });

        if (projectName) {
            cover.drawText("Project", {
                x: 56,
                y: 450,
                size: 11,
                font: boldFont,
                color: navy
            });
            cover.drawText(projectName, {
                x: 56,
                y: 425,
                size: 20,
                font: boldFont,
                color: navy,
                maxWidth: 500
            });
        }

        if (preparedBy) {
            cover.drawText(`Prepared by: ${preparedBy}`, {
                x: 56,
                y: 350,
                size: 14,
                font: regularFont,
                color: navy,
                maxWidth: 500
            });
        }

        const sectionNames = [];

        (detectedSections || []).forEach(section => {
            if (
                productsWithFiles.some(product => product.section === section.title) &&
                !sectionNames.includes(section.title)
            ) {
                sectionNames.push(section.title);
            }
        });

        productsWithFiles.forEach(product => {
            const section = product.section || "Other Products";
            if (!sectionNames.includes(section)) {
                sectionNames.push(section);
            }
        });

        for (const sectionName of sectionNames) {
            const sectionProducts = productsWithFiles.filter(
                product => (product.section || "Other Products") === sectionName
            );

            if (!sectionProducts.length) continue;

            const divider = book.addPage(pageSize);
            divider.drawRectangle({
                x: 0,
                y: 0,
                width: 612,
                height: 792,
                color: rgb(0.96, 0.96, 0.95)
            });
            divider.drawText("SPECIFICATION SECTION", {
                x: 56,
                y: 650,
                size: 12,
                font: boldFont,
                color: gold
            });
            divider.drawText(sectionName, {
                x: 56,
                y: 600,
                size: 24,
                font: boldFont,
                color: navy,
                maxWidth: 500
            });

            for (const product of sectionProducts) {
                for (const file of product.specFiles || []) {
                    const source = await PDFDocument.load(
                        await file.arrayBuffer()
                    );
                    const pages = await book.copyPages(
                        source,
                        source.getPageIndices()
                    );
                    pages.forEach(page => book.addPage(page));
                }
            }
        }

        const pdfBytes = await book.save();
        const blob = new Blob([pdfBytes], { type: "application/pdf" });
        const downloadUrl = URL.createObjectURL(blob);
        const link = document.createElement("a");
        const filename = (projectName || "Specification-Book")
            .trim()
            .replace(/[^a-z0-9]+/gi, "-")
            .replace(/^-|-$/g, "");

        link.href = downloadUrl;
        link.download = `${filename || "Specification-Book"}.pdf`;
        document.body.appendChild(link);
        link.click();
        link.remove();

        setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
    } catch (error) {
        console.error(error);
        alert(
            "Could not create the book. Make sure the attached files are valid, unprotected PDFs."
        );
    } finally {
        if (button) {
            button.disabled = false;
            button.textContent = "Generate Specification Book";
        }
    }
}

renderProducts();
