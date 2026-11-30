/* =====================================================
   GLOBAL DATA
===================================================== */

let detectedSections = [];
let products = [];

/* =====================================================
   PDF IMPORT
===================================================== */

async function readQuote() {

    const file =
        document.getElementById("pdfFile").files[0];

    if (!file) {
        alert("Select a PDF first");
        return;
    }

    try {

        const pdf =
            await pdfjsLib
                .getDocument({
                    data: await file.arrayBuffer()
                })
                .promise;

        let rows = [];

        for (
            let pageNumber = 1;
            pageNumber <= pdf.numPages;
            pageNumber++
        ) {

            const page =
                await pdf.getPage(pageNumber);

            const content =
                await page.getTextContent();

            content.items.forEach(item => {

                rows.push({
                    text: (item.str || "").trim(),
                    x: item.transform[4],
                    y: Math.round(item.transform[5]),
                    page: pageNumber
                });

            });

        }

        const groupedRows =
            buildRowLines(rows);

        console.clear();

        console.log(
            "========== PDF ROWS =========="
        );

        groupedRows.forEach(row => {

            console.log(
                `[P${row.page}] ${row.text}`
            );

        });

        alert(
            "PDF Loaded\n\n" +
            "Pages: " +
            pdf.numPages +
            "\nRows: " +
            groupedRows.length +
            "\n\nOpen F12 > Console"
        );

    }
    catch (error) {

        console.error(error);

        alert(
            "PDF Error: " +
            error.message
        );

    }

}

/* =====================================================
   ROW BUILDER
===================================================== */

function buildRowLines(items) {

    const grouped = [];

    items.forEach(item => {

        if (!item.text)
            return;

        let row =
            grouped.find(r =>

                r.page === item.page &&
                Math.abs(
                    r.y - item.y
                ) < 3

            );

        if (!row) {

            row = {

                page:
                    item.page,

                y:
                    item.y,

                parts: []

            };

            grouped.push(row);

        }

        row.parts.push(item);

    });

    grouped.forEach(row => {

        row.parts.sort(
            (a, b) =>
                a.x - b.x
        );

        row.text =
            row.parts
                .map(
                    p => p.text
                )
                .join(" ")
                .replace(/\s+/g, " ")
                .trim();

    });

    grouped.sort((a, b) => {

        if (
            a.page !== b.page
        ) {

            return (
                a.page - b.page
            );

        }

        return (
            b.y - a.y
        );

    });

    return grouped;

}

/* =====================================================
   SECTION LIST
===================================================== */

function renderSections() {

    const container =
        document.getElementById(
            "sectionList"
        );

    if (!container)
        return;

    if (
        !detectedSections.length
    ) {

        container.innerHTML =
            '<div class="empty-state">No sections detected yet</div>';

        updateSectionDropdown();

        return;

    }

    container.innerHTML = "";

    detectedSections.forEach(
        section => {

            const div =
                document.createElement(
                    "div"
                );

            div.className =
                "section-item";

            div.textContent =
                section.title;

            container.appendChild(
                div
            );

        }
    );

    updateSectionDropdown();

}

/* =====================================================
   PRODUCTS LIST
===================================================== */

function renderProducts() {

    const container =
        document.getElementById(
            "productsContainer"
        );

    if (!container)
        return;

    if (
        !products.length
    ) {

        container.innerHTML =
            '<div class="empty-state">No products loaded yet</div>';

        return;

    }

    container.innerHTML = "";

    products.forEach(product => {

        const card =
            document.createElement(
                "div"
            );

        card.className =
            "product-item";

        card.innerHTML = `
            <strong>${product.section}</strong><br>
            ${product.brand}<br>
            ${product.model}
        `;

        container.appendChild(
            card
        );

    });

}

/* =====================================================
   DROPDOWN UPDATE
===================================================== */

function updateSectionDropdown() {

    const select =
        document.getElementById(
            "manualSection"
        );

    if (!select)
        return;

    select.innerHTML = "";

    detectedSections.forEach(
        section => {

            const option =
                document.createElement(
                    "option"
                );

            option.value =
                section.title;

            option.textContent =
                section.title;

            select.appendChild(
                option
            );

        }
    );

}

/* =====================================================
   MANUAL SECTION
===================================================== */

function showAddSection() {

    document
        .getElementById(
            "addSectionCard"
        )
        .classList
        .remove("hidden");

}

function addSection() {

    const input =
        document.getElementById(
            "sectionName"
        );

    const name =
        input.value.trim();

    if (!name)
        return;

    detectedSections.push({

        title:
            name

    });

    renderSections();

    input.value = "";

}

/* =====================================================
   MANUAL PRODUCT
===================================================== */

function showAddProduct() {

    document
        .getElementById(
            "manualProductCard"
        )
        .classList
        .remove("hidden");

}

function addProduct() {

    const section =
        document.getElementById(
            "manualSection"
        ).value;

    const brand =
        document
            .getElementById(
                "manualBrand"
            )
            .value
            .trim();

    const model =
        document
            .getElementById(
                "manualModel"
            )
            .value
            .trim();

    if (
        !section ||
        !brand ||
        !model
    ) {
        return;
    }

    products.push({

        section,
        brand,
        model

    });

    renderProducts();

    document.getElementById(
        "manualBrand"
    ).value = "";

    document.getElementById(
        "manualModel"
    ).value = "";

}

/* =====================================================
   INITIALIZE
===================================================== */

renderSections();
renderProducts();
