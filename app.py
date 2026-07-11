import os
import uuid
from flask import Flask, render_template, request, jsonify, url_for
from ultralytics import YOLO
from PIL import Image

app = Flask(__name__)

# Konfigurasi
UPLOAD_FOLDER = os.path.join('static', 'uploads')
RESULT_FOLDER = os.path.join('static', 'uploads', 'results')
ALLOWED_EXTENSIONS = {'jpg', 'jpeg', 'png'}
MODEL_PATH = os.path.join('models', 'best.pt')

app.config['UPLOAD_FOLDER'] = UPLOAD_FOLDER
app.config['RESULT_FOLDER'] = RESULT_FOLDER
app.config['MAX_CONTENT_LENGTH'] = 16 * 1024 * 1024  # Maksimal 16MB

# Pastikan folder ada
os.makedirs(UPLOAD_FOLDER, exist_ok=True)
os.makedirs(RESULT_FOLDER, exist_ok=True)

# Muat model YOLOv8s
model = None

# Nama kelas akan dibaca langsung dari model setelah dimuat
CLASS_NAMES = {}

# Deskripsi setiap kelas cacat (akan di-match secara case-insensitive)
CLASS_DESCRIPTIONS = {
    'black beans': 'Biji kopi yang mengalami proses fermentasi berlebih atau pengeringan yang tidak tepat sehingga berwarna hitam.',
    'foreign': 'Benda asing atau kotoran (ranting, batu kecil, kulit) yang tercampur dengan biji kopi.',
    'fungus damage': 'Biji kopi yang terkontaminasi jamur akibat kelembapan tinggi saat penyimpanan.',
    'insect damage': 'Biji kopi yang rusak atau berlubang akibat serangan serangga (hama penggerek).',
    'sour beans': 'Biji kopi yang mengalami fermentasi asam berlebih, biasanya ditandai warna kekuningan atau kecoklatan pucat.'
}


def get_description(class_name):
    """Mengambil deskripsi berdasarkan nama kelas (case-insensitive)."""
    key = class_name.strip().lower()
    return CLASS_DESCRIPTIONS.get(key, '-')


def load_model():
    """Memuat model YOLOv8s dari file best.pt."""
    global model, CLASS_NAMES
    if os.path.exists(MODEL_PATH):
        model = YOLO(MODEL_PATH)

        # Baca nama kelas LANGSUNG dari model, bukan hardcode
        CLASS_NAMES = model.names  # Dict {0: 'NamaKelas0', 1: 'NamaKelas1', ...}
        print(f"[INFO] Model berhasil dimuat dari: {MODEL_PATH}")
        print(f"[INFO] Kelas yang dikenali model: {CLASS_NAMES}")
    else:
        print(f"[WARNING] File model tidak ditemukan di: {MODEL_PATH}")


def allowed_file(filename):
    """Mengecek apakah ekstensi file diizinkan."""
    return '.' in filename and \
           filename.rsplit('.', 1)[1].lower() in ALLOWED_EXTENSIONS


@app.route('/')
def index():
    """Halaman utama website."""
    return render_template('index.html')


@app.route('/detect', methods=['POST'])
def detect():
    """Endpoint untuk mendeteksi cacat biji kopi dari gambar yang diupload."""
    if model is None:
        return jsonify({
            'success': False,
            'error': 'Model belum dimuat. Pastikan file best.pt ada di folder models/'
        }), 500

    # Cek apakah ada file dalam request
    if 'image' not in request.files:
        return jsonify({
            'success': False,
            'error': 'Tidak ada file gambar yang dikirim'
        }), 400

    file = request.files['image']

    if file.filename == '':
        return jsonify({
            'success': False,
            'error': 'Tidak ada file yang dipilih'
        }), 400

    if not allowed_file(file.filename):
        return jsonify({
            'success': False,
            'error': 'Format file tidak didukung. Gunakan format .jpg, .jpeg, atau .png'
        }), 400

    try:
        # Buat nama file unik
        ext = file.filename.rsplit('.', 1)[1].lower()
        unique_name = f"{uuid.uuid4().hex}.{ext}"

        # Simpan gambar yang diupload
        upload_path = os.path.join(app.config['UPLOAD_FOLDER'], unique_name)
        file.save(upload_path)

        # Jalankan deteksi per biji kopi
        # conf=0.25  : hanya tampilkan deteksi yang cukup yakin (>25%)
        # iou=0.7    : threshold NMS tinggi agar box biji yang berdekatan TIDAK dihapus
        # max_det=300 : izinkan hingga 300 biji terdeteksi per gambar
        results = model.predict(
            source=upload_path,
            conf=0.25,
            iou=0.7,
            max_det=300,
            save=False,
            verbose=False
        )

        result = results[0]

        # Simpan gambar hasil deteksi dengan bounding box
        result_name = f"result_{unique_name}"
        result_path = os.path.join(app.config['RESULT_FOLDER'], result_name)

        # Plot hasil deteksi ke gambar
        result_img = result.plot()

        # Konversi BGR ke RGB (OpenCV menggunakan BGR)
        from PIL import Image as PILImage
        result_img_rgb = result_img[:, :, ::-1]
        pil_img = PILImage.fromarray(result_img_rgb)
        pil_img.save(result_path)

        # Ambil data deteksi — nama kelas dibaca dari model.names
        detections = []
        class_summary = {}

        if result.boxes is not None and len(result.boxes) > 0:
            for box in result.boxes:
                cls_id = int(box.cls[0])
                confidence = float(box.conf[0])
                class_name = CLASS_NAMES.get(cls_id, f'Kelas {cls_id}')

                detections.append({
                    'class': class_name,
                    'confidence': round(confidence * 100, 2),
                    'description': get_description(class_name)
                })

                # Hitung ringkasan per kelas
                if class_name not in class_summary:
                    class_summary[class_name] = {
                        'count': 0,
                        'total_confidence': 0,
                        'description': get_description(class_name)
                    }
                class_summary[class_name]['count'] += 1
                class_summary[class_name]['total_confidence'] += confidence

        # Hitung rata-rata confidence per kelas
        summary_list = []
        for cls_name, data in class_summary.items():
            avg_conf = (data['total_confidence'] / data['count']) * 100
            summary_list.append({
                'class': cls_name,
                'count': data['count'],
                'avg_confidence': round(avg_conf, 2),
                'description': data['description']
            })

        # Urutkan berdasarkan jumlah terbanyak
        summary_list.sort(key=lambda x: x['count'], reverse=True)

        # Jika tidak ada cacat yang terdeteksi, anggap gambar bukan/ tidak terdeteksi sebagai biji kopi
        if len(detections) == 0:
            return jsonify({
                'success': False,
                'error': 'Gambar yang diupload tidak terdeteksi sebagai biji kopi (atau tidak ada cacat biji kopi yang dikenali oleh sistem). '
                         'Pastikan foto berisi biji kopi yang jelas dan termasuk jenis: Black Beans, Foreign, Fungus Damage, Insect Damage, atau Sour Beans.'
            }), 400


        return jsonify({
            'success': True,
            'original_image': url_for('static', filename=f'uploads/{unique_name}'),
            'result_image': url_for('static', filename=f'uploads/results/{result_name}'),
            'total_detections': len(detections),
            'detections': detections,
            'summary': summary_list
        })

    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({
            'success': False,
            'error': f'Terjadi kesalahan saat memproses gambar: {str(e)}'
        }), 500


if __name__ == '__main__':
    load_model()
    app.run(debug=True, host='0.0.0.0', port=5000)
