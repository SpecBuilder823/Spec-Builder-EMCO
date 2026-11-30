let detectedSections = [];
let products = [];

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

        let totalItems = 0;

        for (
            let pageNumber = 1;
            pageNumber <= pdf.numPages;
            pageNumber++
        ) {

            const page =
                await pdf.getPage(pageNumber);

            const content =
                await page.getTextContent();

            totalItems +=
                content.items.length;

        }

        alert(
            "PDF Loaded\n\nPages: " +
            pdf.numPages +
            "\nText Items: " +
            totalItems
        );

    }
    catch(error){

        console.error(error);

        alert(
            "PDF Error: " +
            error.message
        );

    }

}

    }

}
