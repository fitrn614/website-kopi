// ============================================
// Elemen DOM
// ============================================
const uploadArea = document.getElementById('upload-area');
const fileInput = document.getElementById('file-input');
const uploadPlaceholder = document.getElementById('upload-placeholder');
const previewContainer = document.getElementById('preview-container');
const previewImage = document.getElementById('preview-image');
const btnRemove = document.getElementById('btn-remove');
const btnDetect = document.getElementById('btn-detect');
const uploadForm = document.getElementById('upload-form');

const uploadSection = document.getElementById('upload-section');
const resultSection = document.getElementById('result-section');
const errorSection = document.getElementById('error-section');

const originalImage = document.getElementById('original-image');
const detectedImage = document.getElementById('detected-image');
const totalCount = document.getElementById('total-count');
const summaryBody = document.getElementById('summary-body');
const detailBody = document.getElementById('detail-body');
const errorMessage = document.getElementById('error-message');

const btnReset = document.getElementById('btn-reset');
const btnErrorReset = document.getElementById('btn-error-reset');

let selectedFile = null;

// ============================================
// Upload Area - Klik
// ============================================
uploadArea.addEventListener('click', function () {
    if (!selectedFile) {
        fileInput.click();
    }
});

fileInput.addEventListener('change', function () {
    if (this.files && this.files[0]) {
        handleFile(this.files[0]);
    }
});

// ============================================
// Upload Area - Drag & Drop
// ============================================
uploadArea.addEventListener('dragover', function (e) {
    e.preventDefault();
    this.classList.add('drag-over');
});

uploadArea.addEventListener('dragleave', function (e) {
    e.preventDefault();
    this.classList.remove('drag-over');
});

uploadArea.addEventListener('drop', function (e) {
    e.preventDefault();
    this.classList.remove('drag-over');

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
        handleFile(e.dataTransfer.files[0]);
    }
});

// ============================================
// Handle File
// ============================================
function handleFile(file) {
    // Validasi tipe file
    const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png'];
    if (!allowedTypes.includes(file.type)) {
        showError('Format file tidak didukung. Gunakan format .jpg, .jpeg, atau .png');
        return;
    }

    // Validasi ukuran file (maks 16 MB)
    if (file.size > 16 * 1024 * 1024) {
        showError('Ukuran file terlalu besar. Maksimal 16 MB.');
        return;
    }

    selectedFile = file;

    // Tampilkan preview
    const reader = new FileReader();
    reader.onload = function (e) {
        previewImage.src = e.target.result;
        uploadPlaceholder.style.display = 'none';
        previewContainer.style.display = 'block';
        btnDetect.disabled = false;
    };
    reader.readAsDataURL(file);
}

// ============================================
// Hapus gambar preview
// ============================================
btnRemove.addEventListener('click', function (e) {
    e.stopPropagation();
    resetUpload();
});

function resetUpload() {
    selectedFile = null;
    fileInput.value = '';
    previewImage.src = '';
    previewContainer.style.display = 'none';
    uploadPlaceholder.style.display = 'block';
    btnDetect.disabled = true;
}

// ============================================
// Kirim gambar untuk deteksi
// ============================================
uploadForm.addEventListener('submit', function (e) {
    e.preventDefault();

    if (!selectedFile) return;

    // Tampilkan loading
    const btnText = btnDetect.querySelector('.btn-text');
    const btnLoading = btnDetect.querySelector('.btn-loading');
    btnText.style.display = 'none';
    btnLoading.style.display = 'inline';
    btnDetect.disabled = true;

    // Sembunyikan section lain
    resultSection.style.display = 'none';
    errorSection.style.display = 'none';

    // Kirim request
    const formData = new FormData();
    formData.append('image', selectedFile);

    fetch('/detect', {
        method: 'POST',
        body: formData
    })
        .then(function (response) {
            return response.json();
        })
        .then(function (data) {
            // Reset tombol
            btnText.style.display = 'inline';
            btnLoading.style.display = 'none';
            btnDetect.disabled = false;

            if (data.success) {
                showResults(data);
            } else {
                showError(data.error || 'Terjadi kesalahan yang tidak diketahui.');
            }
        })
        .catch(function (err) {
            // Reset tombol
            btnText.style.display = 'inline';
            btnLoading.style.display = 'none';
            btnDetect.disabled = false;

            showError('Gagal menghubungi server. Pastikan server Flask sedang berjalan.');
            console.error(err);
        });
});

// ============================================
// Tampilkan hasil deteksi
// ============================================
function showResults(data) {
    // Set gambar
    originalImage.src = data.original_image;
    detectedImage.src = data.result_image;

    // Total deteksi
    const totalBadge = document.getElementById('total-badge');
    const detailCard = document.getElementById('detail-card');
    const summaryTableWrapper = document.querySelector('.summary-table-wrapper');

    totalBadge.innerHTML = 'Total: <strong id="total-count">' + data.total_detections + '</strong> biji kopi cacat terdeteksi';
    totalBadge.style.backgroundColor = '';
    totalBadge.style.color = '';
    totalBadge.style.border = '';

    // Tampilkan kembali tabel
    summaryTableWrapper.style.display = 'block';
    detailCard.style.display = 'block';

    // Bersihkan tabel
    summaryBody.innerHTML = '';
    detailBody.innerHTML = '';

    // Isi tabel ringkasan
    data.summary.forEach(function (item) {
        var row = document.createElement('tr');

        var classCell = document.createElement('td');
        classCell.innerHTML = createClassLabel(item.class);

        var countCell = document.createElement('td');
        countCell.textContent = item.count + ' biji';

        var confCell = document.createElement('td');
        confCell.innerHTML = createConfBadge(item.avg_confidence);

        var descCell = document.createElement('td');
        descCell.textContent = item.description;

        row.appendChild(classCell);
        row.appendChild(countCell);
        row.appendChild(confCell);
        row.appendChild(descCell);
        summaryBody.appendChild(row);
    });

    // Isi tabel detail
    data.detections.forEach(function (item, index) {
        var row = document.createElement('tr');

        var noCell = document.createElement('td');
        noCell.textContent = index + 1;

        var classCell = document.createElement('td');
        classCell.innerHTML = createClassLabel(item.class);

        var confCell = document.createElement('td');
        confCell.innerHTML = createConfBadge(item.confidence);

        row.appendChild(noCell);
        row.appendChild(classCell);
        row.appendChild(confCell);
        detailBody.appendChild(row);
    });

    // Tampilkan section hasil
    resultSection.style.display = 'block';
    errorSection.style.display = 'none';

    // Scroll ke hasil
    resultSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ============================================
// Helper: buat badge confidence
// ============================================
function createConfBadge(value) {
    var level = 'conf-high';
    if (value < 50) {
        level = 'conf-low';
    } else if (value < 80) {
        level = 'conf-mid';
    }
    return '<span class="conf-badge ' + level + '">' + value + '%</span>';
}

// ============================================
// Helper: buat label kelas
// ============================================
function createClassLabel(className) {
    var slug = className.toLowerCase().replace(/\s+/g, '-');
    return '<span class="class-label label-' + slug + '">' + className + '</span>';
}

// ============================================
// Tampilkan error
// ============================================
function showError(message) {
    errorMessage.textContent = message;
    resultSection.style.display = 'none';
    errorSection.style.display = 'block';
    errorSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ============================================
// Tombol reset
// ============================================
btnReset.addEventListener('click', function () {
    resetUpload();
    resultSection.style.display = 'none';
    window.scrollTo({ top: 0, behavior: 'smooth' });
});

btnErrorReset.addEventListener('click', function () {
    resetUpload();
    errorSection.style.display = 'none';
    window.scrollTo({ top: 0, behavior: 'smooth' });
});
